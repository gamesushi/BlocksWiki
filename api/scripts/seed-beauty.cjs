// Explicit, offline, transactional. Run with Strapi stopped.
const path = require('node:path');
const jpkr = process.argv.includes('--jpkr');
if (jpkr) {
  // Keep the curated snapshot separate even when .env points at an existing catalogue.
  process.env.DATABASE_CLIENT = 'sqlite';
  process.env.DATABASE_FILENAME = process.env.JPKR_DATABASE_FILENAME || '.tmp/beauty-jpkr.db';
}
const { createStrapi } = require('@strapi/strapi');
const { catalogSummary, getTemplate, sanitizeAttrs } = require('../dist/src/utils/templates');
const { ensureBaseline } = require('../dist/src/utils/block-perms');
const { writeRevision } = require('../dist/src/api/wiki-page/services/revisions');
const legacy = require('./beauty-catalog.cjs');
const { v1Size, v2Size, v3Size, v4Size, v5Size } = legacy;
const { products, topics, validateCatalogue } = jpkr ? require('./beauty-jpkr.cjs') : legacy;

const originalTopics = new Set(['cleansing', 'niacinamide', 'moisturizers']);
const originalUrls = new Set(legacy.products.slice(0, v1Size).map(p => p.productUrl));
const paragraph = text => ({ blocks: [{ type: 'paragraph', data: { text } }] });

async function seed(app) {
  validateCatalogue(products);
  const store = key => app.store({ type: 'core', name: 'beauty', key });
  const marker = store(jpkr ? 'jpkr-v1' : 'catalog-v6');
  const blocks = app.documents('api::block.block');
  const pages = app.documents('api::wiki-page.wiki-page');
  await app.db.transaction(async () => {
    if (await marker.get()) return console.log('Already initialized. No changes.');
    if (jpkr && ((await blocks.count()) || (await pages.count()) || (await store('catalog-v6').get()))) {
      throw new Error('Expected an empty database for the Japan and Korea edition.');
    }
    // Earlier multi-region editions only. Never apply their offsets to the curated list.
    let base = null;
    for (const [key, size] of jpkr ? [] : [['catalog-v5', v5Size], ['catalog-v4', v4Size], ['catalog-v3', v3Size], ['catalog-v2', v2Size]]) {
      const found = await store(key).get();
      if (!found) continue;
      if (found.count !== size) throw new Error('Unexpected catalogue state. No changes committed.');
      base = size;
      break;
    }
    if (base) {
      const old = await blocks.findMany({
        filters: { templateKey: 'beauty' }, fields: ['productAttrs', 'stance', 'hidden'], limit: -1,
      });
      const seen = { names: new Set(old.map(b => b.productAttrs?.brand + '/' + b.productAttrs?.name)),
        urls: new Set(old.map(b => b.productAttrs?.productUrl)) };
      const fresh = [];
      for (const p of products.slice(base)) {
        const result = sanitizeAttrs(getTemplate('beauty'), p);
        if (!result.ok || seen.urls.has(p.productUrl) || seen.names.has(p.brand + '/' + p.name)) {
          throw new Error('Invalid or conflicting product: ' + p.name);
        }
        const record = await blocks.create({ data: {
          templateKey: 'beauty', stance: 'objective', revision: 1,
          productAttrs: { ...result.attrs, checkedOn: p.checkedOn },
          content: paragraph(catalogSummary(p)),
        } });
        await ensureBaseline(app, record);
        fresh.push(record);
      }
      const ref = b => ({ type: 'block', blockId: b.documentId });
      for (const { slug, title, intro: introText, includes } of topics) {
        const prior = await pages.findFirst({ filters: { slug } });
        const added = fresh.filter(b => includes(b.productAttrs)).map(ref);
        const intro = paragraph(introText);
        if (prior) {
          if (!prior.published || prior.title !== title) throw new Error('Topic changed or missing. No changes committed: ' + slug);
          const items = [...prior.items, ...added];
          const version = prior.version + 1;
          await pages.update({ documentId: prior.documentId, data: { intro, items, version } });
          await writeRevision(app, { pageDocumentId: prior.documentId, version, action: 'update', title, intro, items, summary: '美妆目录第六版' });
        } else {
          // A new topic may also list visible catalogue entries that already exist.
          const items = [...old.filter(b => b.stance === 'objective' && !b.hidden && includes(b.productAttrs)).map(ref), ...added];
          const page = await pages.create({ data: { slug, title, intro, items, published: true, version: 1 } });
          await writeRevision(app, { pageDocumentId: page.documentId, version: 1, action: 'create', title, intro, items, summary: '美妆目录第六版' });
        }
      }
      await marker.set({ value: { count: products.length, topics: topics.length } });
      console.log('Beauty catalogue updated:', fresh.length, 'new products,', topics.length, 'topics.');
      return;
    }
    const previous = !jpkr && await store('initial-catalog-v1').get();
    if (previous ? previous.count !== v1Size : (await blocks.count()) || (await pages.count())) {
      throw new Error('Expected an empty database or the original 12-product catalogue.');
    }
    // Never recreate deleted v1 records or replace user submissions on a URL/name collision.
    const additions = products.slice(previous ? v1Size : 0);
    const existing = previous ? await blocks.findMany({
      filters: { templateKey: 'beauty' }, fields: ['productAttrs', 'stance', 'hidden'], limit: -1,
    }) : [];
    const names = new Set(existing.map(b => b.productAttrs?.brand + '/' + b.productAttrs?.name));
    const urls = new Set(existing.map(b => b.productAttrs?.productUrl));
    const records = [];
    for (const p of additions) {
      const result = sanitizeAttrs(getTemplate('beauty'), p);
      if (!result.ok || urls.has(p.productUrl) || names.has(p.brand + '/' + p.name)) {
        throw new Error('Invalid or conflicting product: ' + p.name);
      }
      const record = await blocks.create({ data: {
        templateKey: 'beauty', stance: 'objective', revision: 1,
        productAttrs: { ...result.attrs, checkedOn: p.checkedOn },
        content: paragraph(catalogSummary(p)),
      } });
      await ensureBaseline(app, record);
      records.push(record);
    }

    for (const topic of topics) {
      const { slug, title, includes } = topic;
      const added = records.filter(b => includes(b.productAttrs)).map(b => ({ type: 'block', blockId: b.documentId }));
      const prior = await pages.findFirst({ filters: { slug } });
      const upgrading = previous && originalTopics.has(slug);
      if (upgrading && (!prior || prior.version !== 1 || !prior.published || prior.title !== title)) {
        throw new Error('Original topic changed or missing. No changes committed: ' + slug);
      }
      if (!upgrading && prior) throw new Error('Topic slug already in use: ' + slug);
      // The new topics also reference original v1 products, such as Revive Eye Serum.
      const original = previous && !upgrading ? existing.filter(b =>
        b.stance === 'objective' && !b.hidden && originalUrls.has(b.productAttrs?.productUrl) &&
        includes(b.productAttrs)
      ).map(b => ({ type: 'block', blockId: b.documentId })) : [];
      const items = [...(prior?.items ?? original), ...added];
      const intro = paragraph(topic.intro);
      const version = prior ? prior.version + 1 : 1;
      const page = prior
        ? await pages.update({ documentId: prior.documentId, data: { intro, items, version } })
        : await pages.create({ data: { slug, title, intro, items, published: true, version } });
      await writeRevision(app, {
        pageDocumentId: page.documentId, version, action: prior ? 'update' : 'create',
        title, intro, items, summary: jpkr ? '日韩美妆精选第一版' : '美妆目录第二版',
      });
    }
    await marker.set({ value: { count: products.length, topics: topics.length } });
    console.log('Beauty catalogue updated:', additions.length, 'new products,', topics.length, 'topics.');
  });
}

async function main() {
  const app = createStrapi({ distDir: path.resolve('dist') });
  try {
    await app.load();
    await seed(app);
  } finally {
    await app.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
