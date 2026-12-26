// Explicit, offline, once per database. Never impersonate an author or reload deleted records.
const path = require('node:path');
const { createStrapi } = require('@strapi/strapi');
const { catalogSummary, getTemplate, sanitizeAttrs } = require('../dist/src/utils/templates');
const { ensureBaseline } = require('../dist/src/utils/block-perms');
const { writeRevision } = require('../dist/src/api/wiki-page/services/revisions');
const products = require('./beauty.json');

async function main() {
  const app = createStrapi({ distDir: path.resolve('dist') });
  try {
    await app.load();
    const marker = app.store({ type: 'core', name: 'beauty', key: 'initial-catalog-v1' });
    if (await marker.get()) return console.log('Already initialized. No changes.');
    const blocks = app.documents('api::block.block');
    const pages = app.documents('api::wiki-page.wiki-page');
    if ((await blocks.count()) || (await pages.count())) {
      throw new Error('Seed requires an empty catalogue and wiki. No records replaced.');
    }
    const seen = new Set();
    const paragraph = text => ({ blocks: [{ type: 'paragraph', data: { text } }] });
    await app.db.transaction(async () => {
      const records = [];
      for (const p of products) {
        const result = sanitizeAttrs(getTemplate('beauty'), p);
        if (!result.ok || seen.has(p.productUrl)) throw new Error('Invalid or duplicate product: ' + p.name);
        seen.add(p.productUrl);
        const record = await blocks.create({ data: {
          templateKey: 'beauty', stance: 'objective', revision: 1,
          productAttrs: { ...result.attrs, checkedOn: p.checkedOn },
          content: paragraph(catalogSummary(p)),
        } });
        await ensureBaseline(app, record);
        records.push(record);
      }
      // A real example of reuse: the same product can belong to several independent indexes.
      for (const [slug, title, text, select] of [
        ['cleansing', '洁面与卸妆', '按剂型区分洁面、卸妆油和卸妆膏。查看单品详情可核对品牌列出的容量和部分成分。', p => p.categoryPath[0] === '清洁'],
        ['niacinamide', '含烟酰胺的单品', '这里按成分收录，不按效果排序。未列出浓度时，不能从成分名称推算用量。', p => p.ingredients.includes('烟酰胺')],
        ['moisturizers', '面霜与保湿凝胶', '这里按产品形态整理保湿单品。不同地区和批次可能有差异，请对照手中包装。', p => p.categoryPath[0] === '保湿'],
      ]) {
        const items = records.filter(b => select(b.productAttrs)).map(b => ({ type: 'block', blockId: b.documentId }));
        const intro = paragraph(text);
        const page = await pages.create({ data: { slug, title, intro, items, published: true, version: 1 } });
        await writeRevision(app, { pageDocumentId: page.documentId, version: 1, action: 'create', title, intro, items });
      }
      await marker.set({ value: { count: records.length } });
    });
    console.log('Beauty catalogue initialized:', products.length, 'products, 3 wiki pages.');
  } finally {
    await app.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
