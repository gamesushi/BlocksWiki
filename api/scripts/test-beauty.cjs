// Integration tests run against a disposable SQLite file, never the configured catalogue.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const SQLite = require('better-sqlite3');
const { getTemplate, sanitizeAttrs, catalogSummary } = require('../dist/src/utils/templates');
const { isSection } = require('../dist/src/utils/sections');
const products = require('./beauty.json');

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
  function seed(expectLegacy = false) {
    const run = spawnSync(process.execPath, ['scripts/seed-beauty.cjs'], { encoding: 'utf8', timeout: 60000 });
    const logs = run.stdout + run.stderr;
    assert.ifError(run.error);
    if (expectLegacy) {
      assert.notEqual(run.status, 0);
      assert.match(logs, /Legacy catalogue detected/);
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
    assert.equal(pages.length, 3);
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
    assert.equal(db.prepare('SELECT count(*) AS n FROM wiki_revisions').get().n, 3);
    for (const table of ['block_revisions', 'blocks']) {
      const { id, product_attrs } = db.prepare('SELECT id, product_attrs FROM ' + table + ' LIMIT 1').get();
      const write = db.prepare('UPDATE ' + table + ' SET product_attrs = ? WHERE id = ?');
      write.run(JSON.stringify({ sourceSite: 'legacy', reviewCount: 0 }), id);
      seed(true);
      write.run(product_attrs, id);
    }
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  } finally {
    db.close();
  }
});
