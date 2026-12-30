const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchTrends } = require('./match-jpkr-trends.cjs');
const { products } = require('./beauty-jpkr.cjs');

test('only exact brand/name matches suggest a source, and external notes stay out', () => {
  const sample = { source: 'fixture', from: '2026-12-01', to: '2026-12-07', metric: 'example',
    rows: [
      { brand: 'KATE', name: '怪兽唇膏03', value: 5, note: 'discard' },
      { brand: 'COSRX', name: 'Dynasty Cream', value: 1 },
      { brand: 'Beauty of Joseon', name: 'dynasty cream', value: 7 },
    ] };
  const { candidates } = matchTrends(sample);
  assert.equal(candidates[0].productUrl, 'https://beautyofjoseon.com/products/dynasty-cream');
  assert.equal(candidates[1].productUrl, 'https://www.kao-kirei.com/ja/item/kbb/kate/4973167820193/');
  assert(!('note' in candidates[1]));
  assert.equal(candidates[2].productUrl, null);
  const altered = products.map(p => p.brand === 'KATE' ? { ...p, name: p.name.split(' · ')[0] + ' · 怪兽唇膏03' } : p);
  assert.equal(matchTrends(sample, altered).candidates[1].status, 'ambiguous');
  assert.throws(() => matchTrends({ ...sample, from: '2026-11-31' }));
  assert.throws(() => matchTrends({ ...sample, to: '2026-11-30' }));
  assert.throws(() => matchTrends({ ...sample, rows: [{ ...sample.rows[0], value: -1 }] }));
});
