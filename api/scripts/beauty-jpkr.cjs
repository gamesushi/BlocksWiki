// This edition has its own snapshot and database. Never apply the v1–v6 offsets here.
const products = require('./beauty-jpkr.json');

const kao = brand => new RegExp('^https://www\\.kao-kirei\\.com/ja/item/' + brand + '/[0-9]{13}/$');
const sources = new Map([
  ['KATE', kao('kbb/kate')],
  ['ALLIE', kao('kbb/allie')],
  ['Curél', kao('kbb/curel')],
  ['Bioré', kao('khg/biore(?:sarasarauv)?')],
  ['Primavista', kao('kbb/primavista')],
  ['SOFINA iP', kao('kbb/sofina-ip')],
  ['SHISEIDO', /^https:\/\/www\.shiseido\.com\/us\/en\/[a-z0-9-]+-[0-9]{13}\.html$/],
  ['COSRX', /^https:\/\/www\.cosrx\.com\/products\/[a-z0-9-]+$/],
  ['Beauty of Joseon', /^https:\/\/beautyofjoseon\.com\/products\/[a-z0-9-]+$/],
]);

const category = name => p => p.categoryPath[0] === name;
const type = (...names) => p => names.includes(p.categoryPath.at(-1));
const topics = [
  ['cleansing', '洁面与卸妆', '卸妆时常见油、膏、水和凝胶。先看你习惯的质地，再查官网使用说明，确认需不需要湿手、乳化或二次清洁。', category('清洁')],
  ['toners', '化妆水、喷雾与棉片', '化妆水按瓶计量，棉片要同时看片数和浸液总量。两罐标有 300 mL 的棉片也可能有不同的尺寸和材质。', type('化妆水', '精华水', '喷雾', '棉片')],
  ['serums', '精华与乳液', '先查产品原名里的成分和数字，再对照官网说明。名称中的数字可能指原料种类数，也可能指浓度。安瓶、泡沫精华和乳液分规格列出。', type('精华', '乳液')],
  ['moisturizers', '面霜与保湿凝胶', '同一品牌也会同时推出面霜和凝胶。可以从质地和包装大小入手，再查看配方。按克和按毫升标注的规格无法直接换算。', category('保湿')],
  ['masks', '面膜与去角质', '片状面膜列出片数，泥膜和去角质液按重量或容量标注。使用前在官网核对是否需要冲洗，以及建议停留时间。', category('面膜与去角质')],
  ['eye-care', '眼霜、眼部精华与眼膜', '眼膜以片计量，眼霜和精华则常用克或毫升。查眼膜时还要留意包装上标的是单片数还是对数。', category('眼部护理')],
  ['sunscreen', '日常防晒', '防晒乳、凝胶和喷雾分开列出。防晒标识按链接所指版本记录，同名产品在其他市场的标识和配方可能不同。', type('防晒', '润色防晒')],
  ['complexion', '妆前、底妆与腮红', '从妆前乳、粉底液到定妆粉和液体腮红，可以按上妆顺序查看。名称末尾的色号对应本次核对的款式，其他色号请在官网切换查看。', category('底妆与颊彩')],
  ['eye-makeup', '眉眼彩妆', '染眉膏、眼影、眼线液和睫毛膏各收录一款。查配方时请核对色号，尤其注意同系列中不同颜色使用的色料。', category('眼妆')],
  ['lips', '唇部护理与唇妆', '从唇膜、润唇膏到唇膏和液体唇釉，先按使用方式挑选。相同系列的不同色号只占一条，配方摘录对应链接中的款式。', category('唇部')],
].map(([slug, title, intro, includes]) => ({ slug, title, intro, includes }));

function validateCatalogue(list) {
  const seen = new Set();
  for (const p of list) {
    const region = ['COSRX', 'Beauty of Joseon'].includes(p.brand) ? '韩系' : '日系';
    const key = p.brand + '/' + p.name.split(' · ')[0].trim().toLowerCase();
    if (!sources.get(p.brand)?.test(p.productUrl) || p.region !== region ||
        !p.name.trim() || !p.volume || !p.ingredients.length || seen.has(p.productUrl) || seen.has(key) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(p.checkedOn) || !topics.some(t => t.includes(p))) {
      throw new Error('Invalid, duplicate or unreferenced product: ' + key);
    }
    seen.add(key);
    seen.add(p.productUrl);
  }
}

module.exports = { products, topics, validateCatalogue };
