// Apply an optional local editorial snapshot. Photo URLs stay in the local dataset.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const filename = process.argv.includes('--trial')
  ? '.tmp/jpkr-trial.db'
  : process.env.JPKR_DATABASE_FILENAME || '.tmp/beauty-jpkr.db';
process.env.DATABASE_CLIENT = 'sqlite';
process.env.DATABASE_FILENAME = filename;
const { createStrapi } = require('@strapi/strapi');
const { catalogSummary, getTemplate, sanitizeAttrs } = require('../dist/src/utils/templates');
const { writeBlockRevision, ensureBaseline } = require('../dist/src/utils/block-perms');
const { products, validateCatalogue } = require('./beauty-jpkr.cjs');

const escapeText = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const header = text => ({ type: 'header', data: { level: 3, text } });
const paragraph = text => ({ type: 'paragraph', data: { text: escapeText(text) } });

function compose(p, d, ids) {
  const japanese = p.region === '日系';
  const store = d.currency === 'JPY' ? '花王日本官方商城含税价' : '资生堂美国官网美元价';
  const blocks = [
    // Storing the cover in the revision keeps it through edits and restores.
    { type: 'image', data: { file: { url: d.image }, caption: '' } },
    header(japanese ? '产品介绍' : '质地与适用需求'), paragraph(d.description),
  ];
  if (d.formula) blocks.push(header('配方亮点'), paragraph(d.formula));
  blocks.push(header('使用方法'), paragraph(d.usage));
  if (d.comparison) {
    const compare = paragraph(d.comparison);
    const target = ids.get(d.related);
    if (d.related) {
      assert(target && /^[a-z0-9]+$/i.test(target), 'Unknown related product');
      compare.data.text += ' <a class="link link-primary" href="/block/' + target + '">' + escapeText(d.relatedName) + ' →</a>';
    } else {
      compare.data.text = escapeText(d.relatedName) + ' · ' + compare.data.text;
    }
    blocks.push(header('对比看看'), compare);
  }
  blocks.push(header(d.currency === 'JPY' ? '日本官网成分表' : '品牌公开成分 · INCI'),
    paragraph(d.legend || '对应上方链接所示规格或色号，配方可能随销售地区和批次调整，请以包装为准。'),
    paragraph(d.composition),
    paragraph(d.sourceNote || ('图片与配方来自品牌官网。参考价采用' + store + '，对应 ' + d.priceSize + ' 规格。中文名称为编辑译名。')));
  return { blocks };
}

async function apply(app, entries) {
  const db = app.config.get('database.connection');
  assert(db.client === 'sqlite' && path.resolve(db.connection.filename) === path.resolve(filename));
  validateCatalogue(products);
  const blocks = app.documents('api::block.block');
  const store = key => app.store({ type: 'core', name: 'beauty', key });
  await app.db.transaction(async () => {
    assert.equal((await store('jpkr-v1').get())?.count, products.length, 'Seed the Japan/Korea edition first');
    const marker = store('jpkr-details-v1');
    if (await marker.get()) return console.log('Already applied. No changes.');
    const known = new Set(products.map(p => p.productUrl));
    assert.deepEqual(new Set(Object.keys(entries)), known);
    const all = await blocks.findMany({ filters: { templateKey: 'beauty' }, limit: -1 });
    const ids = new Map(), originals = new Map();
    for (const b of all) {
      const url = b.productAttrs?.productUrl;
      if (!known.has(url)) continue;
      assert(!ids.has(url) && b.stance === 'objective' && !b.hidden && b.revision === 1 &&
        !b.coverImageUrl && !b.description && b.content?.blocks?.length === 1 &&
        b.content.blocks[0].data.text === catalogSummary(b.productAttrs), 'Edited or duplicate entry: ' + url);
      ids.set(url, b.documentId);
      originals.set(url, b);
    }
    assert.equal(ids.size, products.length, 'Missing catalogue entry');
    const images = new Set();
    const plan = products.map(p => {
      const b = originals.get(p.productUrl);
      const d = entries[p.productUrl];
      const image = new URL(d.image);
      const source = new URL(p.productUrl);
      const cdn = { COSRX: '/s/files/1/0513/3775/6828/', 'Beauty of Joseon': '/s/files/1/0558/4135/7989/' }[p.brand];
      const shopPhoto = cdn && image.origin === 'https://cdn.shopify.com' && image.pathname.startsWith(cdn);
      assert((image.origin === source.origin || shopPhoto) && !image.username && !image.password && !images.has(d.image));
      images.add(d.image);
      assert(Number.isFinite(d.price) && d.price > 0 && d.currency === (source.hostname === 'www.kao-kirei.com' ? 'JPY' : 'USD'));
      assert(d.description?.trim() && d.usage?.trim() && d.composition?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(d.checkedOn));
      assert(d.sourceNote || d.priceSize);
      const old = b.productAttrs;
      const expected = sanitizeAttrs(getTemplate('beauty'), p);
      assert(expected.ok);
      assert.deepEqual(old, { ...expected.attrs, checkedOn: p.checkedOn }, 'Edited product attributes: ' + p.productUrl);
      const result = sanitizeAttrs(getTemplate('beauty'), {
        ...old, price: d.price, currency: d.currency, skinTypes: d.skinTypes ?? old.skinTypes,
        ingredients: [...new Set([...old.ingredients, ...(d.ingredients ?? [])])],
      });
      assert(result.ok);
      const productAttrs = { ...result.attrs, checkedOn: d.checkedOn };
      return { b, content: compose(p, d, ids), productAttrs, image: d.image };
    });
    for (const { b, productAttrs, content, image } of plan) {
      await ensureBaseline(app, b);
      const saved = await blocks.update({ documentId: b.documentId, data: { content, productAttrs, templateKey: 'beauty', revision: 2 } });
      assert.equal(saved.coverImageUrl, image);
      await writeBlockRevision(app, { blockDocumentId: b.documentId, version: 2, action: 'update',
        templateKey: 'beauty', content, productAttrs, summary: '补全商品图、价格、介绍、成分和用法' });
    }
    await marker.set({ value: { count: plan.length } });
    console.log('Updated', plan.length, 'products in', filename);
  });
}

async function main() {
  if (!fs.existsSync(filename)) throw new Error('Missing ' + filename);
  const entries = JSON.parse(fs.readFileSync(process.env.JPKR_DETAILS_FILE || '.local/jpkr-details.json', 'utf8'));
  const app = createStrapi({ distDir: path.resolve('dist') });
  try { await app.load(); await apply(app, entries); } finally { await app.destroy(); }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
