// Local, editorial use only. One authorised aggregate export per reporting period.
// Keep review notes, author identifiers and external metrics out of the public catalogue.
const fs = require('node:fs');
const { products, validateCatalogue } = require('./beauty-jpkr.cjs');

const normalize = s => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const nonempty = s => typeof s === 'string' && s.trim().length > 0;
const day = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;

function matchTrends(input, catalogue = products) {
  const { source, from, to, metric, rows } = input;
  if (!nonempty(source) || !nonempty(metric) || !day(from) || !day(to) || from > to || !Array.isArray(rows)) {
    throw new Error('Expected source, from, to, metric and rows for a single reporting period.');
  }
  validateCatalogue(catalogue);
  const candidates = rows.map(({ brand, name, value }) => {
    if (!nonempty(brand) || !nonempty(name) || !Number.isFinite(value) || value < 0) {
      throw new Error('Expected a brand, product name and non-negative aggregate value.');
    }
    const hits = catalogue.filter(p => normalize(p.brand) === normalize(brand) &&
      p.name.split(' · ').some(alias => normalize(alias) === normalize(name)));
    const match = hits.length === 1 ? hits[0] : null;
    return {
      brand, name, value,
      status: match ? 'verify' : hits.length ? 'ambiguous' : 'unmatched',
      productUrl: match?.productUrl ?? null, checkedOn: match?.checkedOn ?? null,
    };
  });
  return { source, from, to, metric, candidates: candidates.sort((a, b) => b.value - a.value) };
}

if (require.main === module) {
  const data = JSON.parse(fs.readFileSync(process.argv[2] || 0, 'utf8'));
  console.log(JSON.stringify(matchTrends(data), null, 2));
}
module.exports = { matchTrends };
