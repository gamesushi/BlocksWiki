// Offline editorial data. Release 1 is the original 12 products and three topics.
const products = require('./beauty.json');
const v1Size = 12;
const v2Size = 100;
const v3Size = 133;
const v4Size = 152;
const v5Size = 171;
const hosts = {
  'Beauty of Joseon': 'beautyofjoseon.com',
  'The Ordinary': 'theordinary.com',
  COSRX: 'www.cosrx.com',
  'The INKEY List': 'www.theinkeylist.com',
  Naturium: 'naturium.com',
  'Tower 28 Beauty': 'www.tower28beauty.com',
  Glossier: 'www.glossier.com',
  KraveBeauty: 'kravebeauty.com',
  BYOMA: 'byoma.com',
};

const group = (...parents) => p => parents.includes(p.categoryPath[0]);
const type = (...leaves) => p => leaves.includes(p.categoryPath.at(-1));
const topics = [
  ['cleansing', '洁面与卸妆',
    '想找洁面产品，可以先看洁面凝胶和泡沫洁面。卸妆油和卸妆膏单独归类。比较容量时留意单位，同一款的不同规格合并在一条资料里。',
    group('清洁')],
  ['niacinamide', '含烟酰胺的单品',
    '从洁面到面霜，烟酰胺会出现在不同剂型中。收录依据是品牌页面明确列出了 Niacinamide。没有列出浓度的产品，不能从成分表推算百分比。本站只摘录部分成分，未收录不代表不含。',
    p => p.ingredients.includes('烟酰胺')],
  ['moisturizers', '面霜与保湿凝胶',
    '先按面霜或凝胶挑选，再看成分和规格。例如，角鲨烷和烟酰胺都可出现在不同品牌的面霜中。按克标重和按毫升标容的产品不能直接比较单位价格。',
    group('保湿')],
  ['serums', '精华与乳液',
    '从透明质酸、维生素 C 衍生物到多肽，这里把精华和乳液放在一起比较。产品名中的百分比只对应品牌指定的原料或复合物。核对时要同时看成分名称、浓度和包装容量。',
    type('精华', '乳液')],
  ['toners', '化妆水、喷雾与棉片',
    '同样是液态配方，瓶装水、喷雾和预浸棉片的计量方式不同。棉片标出的毫升数指整罐液体容量，片数另列。比较时先看包装形式，再查配方。',
    type('化妆水', '精华水', '喷雾', '棉片')],
  ['masks', '面膜与去角质产品',
    '泥膜、凝胶面膜、洗去式凝胶和去角质液分开标注。泥膜可按容量比较，独立包装面膜按片数比较。是否需要冲洗和停留多久，请看每款产品官网上的使用说明。',
    group('面膜与去角质')],
  ['eye-care-makeup', '眼周护理与眉眼彩妆',
    '眼霜、眼部精华和眼膜归入眼部护理。染眉膏、睫毛膏和眼影棒归入眼妆。查找时可按使用部位和剂型区分，同一款彩妆的多个色号合并展示，具体配方以对应色号为准。',
    group('眼部护理', '眼妆')],
  ['body-care', '身体清洁与保湿',
    '从沐浴露、磨砂膏到身体乳、身体霜和局部护理棒，先分清洗去型和留肤型，再核对成分。瓶装和棒状产品的单位不同，规格保留品牌原始标法。',
    group('身体护理')],
  ['lips', '唇部护理与唇妆',
    '润唇膏、润唇精华和唇膜按护理形式收录，唇线笔、唇油和唇膏按彩妆形式收录。多色或多香型产品只收录一次，查看完整配方时请在官网切换到对应版本。',
    group('唇部')],
  ['complexion', '底妆、腮红与修容',
    '从润色底妆、粉饼到液体腮红、腮红膏和修容膏，按剂型查找相近的单品。同一系列不同色号可能使用不同色料，摘录成分只供定位产品，完整清单请对照具体色号的官网说明。',
    group('底妆与颊彩')],
  ['sunscreen', '防晒',
    '这里收录面部防晒和带防晒值的润色产品。SPF 和 PA 按品牌页面原样记录，不同地区版本的防晒值和配方可能不同。化学防晒和物理防晒的区分请以完整成分表为准。',
    type('防晒', '润色防晒')],
].map(([slug, title, intro, includes]) => ({ slug, title, intro, includes }));

function validateCatalogue(list) {
  const urls = new Set();
  const names = new Set();
  for (const product of list) {
    const { brand, name, productUrl, checkedOn, ingredients, volume } = product;
    const url = new URL(productUrl);
    const path = brand === 'The Ordinary' ? /^\/en-us\/[\w-]+\.html$/ : /^\/products\/[\w-]+$/;
    const key = brand + '/' + name.trim().toLowerCase();
    if (!Object.hasOwn(hosts, brand) || !name.trim() || url.origin !== 'https://' + hosts[brand] || !path.test(url.pathname) ||
        url.origin + url.pathname !== productUrl || !volume || !ingredients?.length ||
        !/^\d{4}-\d{2}-\d{2}$/.test(checkedOn) || urls.has(productUrl) || names.has(key) ||
        !topics.some(t => t.includes(product))) {
      throw new Error('Invalid, duplicate or unreferenced product: ' + key);
    }
    urls.add(productUrl);
    names.add(key);
  }
}

module.exports = { products, v1Size, v2Size, v3Size, v4Size, v5Size, topics, validateCatalogue };
