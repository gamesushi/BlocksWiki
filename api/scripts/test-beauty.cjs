// Integration tests run against a disposable SQLite file, never the configured catalogue.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const SQLite = require('better-sqlite3');
const seedTimeout = 180_000; // Includes cold Strapi startup and SQLite migrations.
const { getTemplate, sanitizeAttrs, catalogSummary } = require('../dist/src/utils/templates');
const { isSection } = require('../dist/src/utils/sections');
const { products, topics, validateCatalogue } = require('./beauty-catalog.cjs');

test('190 distinct product pages on the matching official domains', () => {
  assert.equal(products.length, 190);
  assert.equal(new Set(products.map(p => p.brand)).size, 9);
  validateCatalogue(products);
  const [first, second] = products;
  assert.throws(() => validateCatalogue([first, { ...second, productUrl: first.productUrl }]));
  assert.throws(() => validateCatalogue([first, { ...second, name: first.name }]));
  assert.throws(() => validateCatalogue([{ ...first, productUrl: first.productUrl.replace('.com/', '.com.example.com/') }]));
  assert.throws(() => validateCatalogue([{ ...first, productUrl: 'https://beautyofjoseon.com/' }]));
});

test('only sourced beauty products can use the structured template', () => {
  assert.equal(getTemplate('recipe'), undefined);
  assert.equal(getTemplate('travel'), undefined);
  assert(!isSection('food') && !isSection('travel') && isSection('beauty'));
  const tpl = getTemplate('beauty');
  const sample = products[0];
  for (const productUrl of ['', 'https://www.cosme.net.tw/products/1', 'javascript:void(0)', 'https://name:secret@example.com']) {
    assert.equal(sanitizeAttrs(tpl, { ...sample, productUrl }).ok, false);
  }
  for (const p of products) {
    const result = sanitizeAttrs(tpl, { ...p, rating: 7, reviewCount: 88, sourceSite: 'legacy' });
    assert(result.ok);
    for (const key of ['rating', 'reviewCount', 'sourceSite', 'checkedOn']) assert(!(key in result.attrs));
    const checked = { ...result.attrs, checkedOn: p.checkedOn };
    assert.equal(sanitizeAttrs(tpl, checked, checked).attrs.checkedOn, p.checkedOn);
    const updated = sanitizeAttrs(tpl, { ...checked, volume: '42 mL' }, checked).attrs;
    assert(!updated.checkedOn);
    assert(catalogSummary(updated).includes('42 mL'));
  }
});

test('offline seed, reuse, edits, idempotence and refusal of legacy data', async t => {
  fs.mkdirSync('.tmp', { recursive: true });
  const dir = fs.mkdtempSync('.tmp/test-beauty-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const filename = path.join(dir, 'test.db');
  Object.assign(process.env, {
    DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: filename, STRAPI_TELEMETRY_DISABLED: 'true',
    BLOCKWIKI_ADMINS: '', BROWSER: 'false',
  });
  function seed(expectedError) {
    const run = spawnSync(process.execPath, ['scripts/seed-beauty.cjs'], { encoding: 'utf8', timeout: seedTimeout });
    const logs = run.stdout + run.stderr;
    assert.ifError(run.error);
    if (expectedError) {
      assert.notEqual(run.status, 0);
      assert.match(logs, expectedError);
    } else assert.equal(run.status, 0, logs);
    return logs;
  }
  seed();
  assert.match(seed(), /Already initialized/);
  const app = await require('@strapi/strapi').createStrapi({ distDir: path.resolve('dist') }).load();
  try {
    const docs = app.documents('api::block.block');
    const blocks = await docs.findMany({ limit: -1 });
    assert.equal(blocks.length, products.length);
    assert(blocks.every(b => b.stance === 'objective' && b.locked && b.section === 'beauty' &&
      !b.creatorName && !b.coverImageUrl && b.productAttrs.checkedOn && b.searchText.includes(b.productAttrs.name)));
    const pages = await app.documents('api::wiki-page.wiki-page').findMany({ limit: -1 });
    assert.equal(pages.length, 11);
    const byId = new Map(blocks.map(b => [b.documentId, b.productAttrs.productUrl]));
    assert.deepEqual(new Set(byId.values()), new Set(products.map(p => p.productUrl)));
    for (const topic of topics) {
      const page = pages.find(p => p.slug === topic.slug);
      assert(page.published);
      assert.deepEqual(page.items.map(item => byId.get(item.blockId)).sort(),
        products.filter(topic.includes).map(p => p.productUrl).sort());
    }
    assert.equal(pages.flatMap(p => p.items).length, 220);
    const target = blocks.find(b => b.productAttrs.name === 'Dynasty Cream');
    assert.equal(pages.filter(p => p.items.some(item => item.blockId === target.documentId)).length, 2);
    const ctx = {
      state: { user: { isAdmin: true, id: 1, username: 'test' } },
      params: { id: target.documentId },
      request: { body: { data: { baseRevision: 1, templateKey: 'beauty', content: target.content,
        productAttrs: { ...target.productAttrs, volume: '42 mL' } } } },
    };
    const controller = app.controller('api::block.block');
    await controller.update(ctx);
    const after = await docs.findOne({ documentId: target.documentId });
    assert.equal(after.revision, 2);
    assert(!after.productAttrs.checkedOn);
    assert.match(after.content.blocks[0].data.text, /42 mL/);
    await controller.update(ctx);
    assert.equal(ctx.status, 409);
  } finally {
    await app.destroy();
  }
  const db = new SQLite(filename, { fileMustExist: true });
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM block_revisions').get().n, products.length + 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM wiki_revisions').get().n, 11);
    for (const table of ['block_revisions', 'blocks']) {
      const { id, product_attrs } = db.prepare('SELECT id, product_attrs FROM ' + table + ' LIMIT 1').get();
      const write = db.prepare('UPDATE ' + table + ' SET product_attrs = ? WHERE id = ?');
      write.run(JSON.stringify({ sourceSite: 'legacy', reviewCount: 0 }), id);
      seed(/Legacy catalogue detected/);
      write.run(product_attrs, id);
    }
    // Reconstruct v1 in this disposable file, retaining the edited Dynasty Cream.
    db.exec(`
      DELETE FROM blocks WHERE id NOT IN (SELECT id FROM blocks ORDER BY id LIMIT 12);
      DELETE FROM block_revisions WHERE block_document_id NOT IN (SELECT document_id FROM blocks);
      DELETE FROM wiki_pages WHERE slug NOT IN ('cleansing', 'niacinamide', 'moisturizers');
      DELETE FROM wiki_revisions WHERE page_document_id NOT IN (SELECT document_id FROM wiki_pages);
      UPDATE wiki_pages SET items = (SELECT json_group_array(json(value)) FROM json_each(wiki_pages.items)
        WHERE json_extract(value, '$.blockId') IN (SELECT document_id FROM blocks));
      UPDATE wiki_revisions SET items = (SELECT items FROM wiki_pages WHERE document_id = page_document_id);
      UPDATE strapi_core_store_settings SET key = 'core_beauty_initial-catalog-v1', value = '{"count":12}'
        WHERE key = 'core_beauty_catalog-v6';
      UPDATE wiki_pages SET version = 2 WHERE slug = 'moisturizers';
    `);
    seed(/Original topic changed/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM blocks').get().n, 12);
    assert.equal(db.prepare('SELECT count(*) AS n FROM wiki_revisions').get().n, 3);
    db.exec("UPDATE wiki_pages SET version = 1 WHERE slug = 'moisturizers'");
    assert.match(seed(), /178 new products/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM blocks').get().n, 190);
    assert.equal(db.prepare('SELECT count(*) AS n FROM wiki_revisions').get().n, 14);
    assert.equal(db.prepare('SELECT sum(json_array_length(items)) AS n FROM wiki_pages').get().n, 220);
    assert.equal(db.prepare("SELECT json_extract(product_attrs, '$.volume') AS size FROM blocks WHERE revision = 2").get().size, '42 mL');
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    // Reconstruct earlier releases and upgrade each to the current one.
    for (const [size, key, added, before] of [[171, 'catalog-v5', 19, 11], [152, 'catalog-v4', 38, 11], [133, 'catalog-v3', 57, 10], [100, 'catalog-v2', 90, 10]]) {
      db.exec(`
        DELETE FROM blocks WHERE id NOT IN (SELECT id FROM blocks ORDER BY id LIMIT ${size});
        DELETE FROM block_revisions WHERE block_document_id NOT IN (SELECT document_id FROM blocks);
        DELETE FROM wiki_pages WHERE slug = 'sunscreen' AND ${before} = 10;
        DELETE FROM strapi_core_store_settings WHERE key IN ('core_beauty_catalog-v2', 'core_beauty_catalog-v3', 'core_beauty_catalog-v4', 'core_beauty_catalog-v5');
        DELETE FROM wiki_revisions WHERE page_document_id NOT IN (SELECT document_id FROM wiki_pages);
        UPDATE wiki_pages SET items = (SELECT json_group_array(json(value)) FROM json_each(wiki_pages.items)
          WHERE json_extract(value, '$.blockId') IN (SELECT document_id FROM blocks));
        UPDATE strapi_core_store_settings SET key = 'core_beauty_${key}', value = '{"count":${size},"topics":${before}}'
          WHERE key = 'core_beauty_catalog-v6';
      `);
      assert.equal(db.prepare('SELECT count(*) AS n FROM wiki_pages').get().n, before);
      assert.match(seed(), new RegExp(added + ' new products'));
      assert.equal(db.prepare('SELECT count(*) AS n FROM blocks').get().n, 190);
      assert.equal(db.prepare('SELECT count(*) AS n FROM wiki_pages').get().n, 11);
      assert.equal(db.prepare('SELECT sum(json_array_length(items)) AS n FROM wiki_pages').get().n, 220);
    }
    db.exec("UPDATE strapi_core_store_settings SET value = '{\"count\":99}' WHERE key = 'core_beauty_catalog-v6'");
    assert.match(seed(), /Already initialized/);
    db.exec(`UPDATE strapi_core_store_settings SET key = 'core_beauty_catalog-v5' WHERE key = 'core_beauty_catalog-v6'`);
    seed(/Unexpected catalogue state/);
    db.exec(`UPDATE strapi_core_store_settings SET key = 'core_beauty_catalog-v6' WHERE key = 'core_beauty_catalog-v5'`);
    assert.match(seed(), /Already initialized/);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  } finally {
    db.close();
  }
});

test('Japan and Korea edition has an independent store and verifiable topic links', t => {
  const edition = require('./beauty-jpkr.cjs');
  const [a, b] = edition.products;
  edition.validateCatalogue(edition.products);
  assert.throws(() => edition.validateCatalogue([a, { ...b, productUrl: a.productUrl }]));
  assert.throws(() => edition.validateCatalogue([{ ...a, region: '日系' }]));
  const kate = edition.products.find(p => p.brand === 'KATE');
  assert.throws(() => edition.validateCatalogue([{ ...kate, brand: 'Curél' }]));
  assert.throws(() => edition.validateCatalogue([{ ...kate, productUrl: kate.productUrl + '?tracking=test' }]));

  fs.mkdirSync('.tmp', { recursive: true });
  const dir = fs.mkdtempSync('.tmp/test-jpkr-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const filename = path.join(dir, 'edition.db');
  const seed = () => spawnSync(process.execPath, ['scripts/seed-beauty.cjs', '--jpkr'], {
    encoding: 'utf8', timeout: seedTimeout,
    env: { ...process.env, JPKR_DATABASE_FILENAME: filename, STRAPI_TELEMETRY_DISABLED: 'true',
      BLOCKWIKI_ADMINS: '', BROWSER: 'false' },
  });
  const result = seed();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(seed().stdout, /Already initialized/);
  const db = new SQLite(filename, { fileMustExist: true });
  try {
    const rows = db.prepare('SELECT document_id, facet_region, product_attrs FROM blocks').all();
    assert.equal(rows.length, 100);
    assert.equal(rows.filter(b => b.facet_region === '日系').length, 39);
    assert.equal(rows.filter(b => b.facet_region === '韩系').length, 61);
    const expected = new Map(edition.products.map(p => [p.productUrl, p]));
    assert.equal(expected.size, 100);
    const byId = new Map();
    for (const row of rows) {
      const attrs = JSON.parse(row.product_attrs);
      const source = expected.get(attrs.productUrl);
      assert(source);
      for (const [key, value] of Object.entries(source)) assert.deepEqual(attrs[key], value);
      byId.set(row.document_id, attrs.productUrl);
    }
    const pages = db.prepare('SELECT slug, items FROM wiki_pages WHERE published = 1').all();
    assert.equal(pages.length, 10);
    for (const topic of edition.topics) {
      const page = pages.find(p => p.slug === topic.slug);
      const urls = JSON.parse(page.items).map(item => byId.get(item.blockId));
      assert(urls.length > 0);
      assert.deepEqual(urls, edition.products.filter(topic.includes).map(p => p.productUrl));
    }
    // No private data or network required. Use fictional details with unique URLs on each expected host.
    const detailsFile = path.join(dir, 'sample.json');
    const details = Object.fromEntries(edition.products.map((p, i) => [p.productUrl, {
      price: i + 1, currency: p.productUrl.includes('kao-kirei.com/') ? 'JPY' : 'USD',
      image: new URL('/fixture/' + i + '.jpg', p.productUrl).href, checkedOn: p.checkedOn,
      description: 'Description ' + i, usage: 'Usage ' + i, composition: 'Ingredients ' + i, priceSize: p.volume,
    }]));
    fs.writeFileSync(detailsFile, JSON.stringify(details));
    const enrich = () => spawnSync(process.execPath, ['scripts/enrich-jpkr.cjs'], {
      encoding: 'utf8', timeout: seedTimeout,
      env: { ...process.env, JPKR_DATABASE_FILENAME: filename, JPKR_DETAILS_FILE: detailsFile,
        STRAPI_TELEMETRY_DISABLED: 'true', BLOCKWIKI_ADMINS: '', BROWSER: 'false' },
    });
    const last = rows.at(-1);
    const update = db.prepare('UPDATE blocks SET product_attrs = ? WHERE document_id = ?');
    update.run(JSON.stringify({ ...JSON.parse(last.product_attrs), tags: ['edited'] }), last.document_id);
    assert.match(enrich().stderr, /Edited product attributes/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM blocks WHERE revision != 1').get().n, 0);
    update.run(last.product_attrs, last.document_id);
    const applied = enrich();
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.match(enrich().stdout, /Already applied/);
    for (const row of db.prepare('SELECT document_id, cover_image_url, revision, product_attrs, content FROM blocks').all()) {
      const source = byId.get(row.document_id);
      const profile = details[source];
      assert.equal(row.revision, 2);
      assert.equal(row.cover_image_url, profile.image);
      assert.equal(JSON.parse(row.product_attrs).price, profile.price);
      const blocks = JSON.parse(row.content).blocks;
      assert.equal(blocks[0].data.file.url, profile.image);
      for (const field of ['description', 'usage', 'composition']) assert(blocks.some(b => b.data.text === profile[field]));
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM block_revisions').get().n, 200);
    assert.deepEqual(db.prepare('SELECT slug, items FROM wiki_pages WHERE published = 1').all(), pages);
    db.exec("DELETE FROM strapi_core_store_settings WHERE key = 'core_beauty_jpkr-v1'");
    const collision = seed();
    assert.notEqual(collision.status, 0);
    assert.match(collision.stderr, /Expected an empty database/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM blocks').get().n, 100);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  } finally {
    db.close();
  }
});
