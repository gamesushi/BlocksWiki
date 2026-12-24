/**
 * 分类模板：一类内容（美妆单品、菜谱、景点）的结构化字段定义。
 *
 * 唯一事实来源在这里。前端通过 GET /templates 读取，用它渲染表单、详情卡和筛选；
 * 后端用它校验写入（sanitizeAttrs）和派生筛选列（deriveFacets）。
 *
 * 数据存在 Block 的 productAttrs（JSON）里。字段名是历史遗留（最初只有美妆），
 * 现在它是"模板属性"的通用存放处，templateKey 说明用的是哪个模板。
 *
 * enabled=false 的模板字段已定义好，但前端不展示、后端不接受写入，等要做这个分类时打开即可。
 * 现在三个模板都已启用，分别对应 美妆 / 美食 / 旅游 三个板块（src/utils/sections.ts）。
 */

export type FieldType = 'text' | 'longtext' | 'number' | 'enum' | 'multi' | 'tags' | 'path' | 'url';

export type FieldDef = {
  key: string;
  type: FieldType;
  required?: boolean;
  /** text/longtext/url：最大长度；tags/multi/path：最大条目数；number：最大值 */
  max?: number;
  min?: number;
  /** enum/multi 的可选值（存库的值）。展示文案走前端词典 Template.<tpl>.options.<key>.<value> */
  options?: string[];
  /** 只读：导入数据带来的字段（评分、来源等），编辑时原样保留，不接受用户修改 */
  readonly?: boolean;
  /** 这个字段派生到哪个筛选列 */
  facet?: 'category' | 'brand' | 'region';
};

export type TemplateDef = {
  key: string;
  enabled: boolean;
  /** 发布表单的分类建议（存库值；最顶层分类），用户也可以自己写 */
  categoryHints?: string[];
  /** 详情卡与卡片标题由哪些字段拼成 */
  titleFields: string[];
  fields: FieldDef[];
};

const TEXT_ITEM_MAX = 60;

export const TEMPLATES: TemplateDef[] = [
  {
    key: 'beauty',
    enabled: true,
    titleFields: ['brand', 'name'],
    fields: [
      { key: 'brand', type: 'text', required: true, max: 120, facet: 'brand' },
      { key: 'name', type: 'text', required: true, max: 200 },
      { key: 'line', type: 'text', max: 200 },
      { key: 'series', type: 'text', max: 120 },
      { key: 'categoryPath', type: 'path', max: 4, facet: 'category' },
      // 存库值沿用导入数据的中文值，避免改 11 万行；展示文案走词典
      { key: 'region', type: 'enum', options: ['日系', '韩系', '台系', '欧美', '国货', '其他'], facet: 'region' },
      { key: 'price', type: 'number', min: 0, max: 10_000_000 },
      { key: 'currency', type: 'enum', options: ['JPY', 'KRW', 'TWD', 'CNY', 'HKD', 'USD', 'EUR'] },
      { key: 'volume', type: 'text', max: 40 },
      { key: 'skinTypes', type: 'multi', options: ['dry', 'oily', 'combination', 'sensitive', 'normal'] },
      { key: 'ingredients', type: 'tags', max: 50 },
      { key: 'tags', type: 'tags', max: 60 },
      { key: 'productUrl', type: 'url', max: 2048 },
      // 导入数据（cosme）带来的字段：保留、展示，不可编辑
      { key: 'rating', type: 'number', readonly: true },
      { key: 'reviewCount', type: 'number', readonly: true },
      { key: 'bestRating', type: 'number', readonly: true },
      { key: 'sourceSite', type: 'text', readonly: true },
      { key: 'categoryTagIds', type: 'tags', readonly: true },
      { key: 'reviews', type: 'tags', readonly: true },
    ],
  },
  {
    key: 'recipe',
    enabled: true,
    categoryHints: ['家常菜', '烘焙甜点', '汤羹', '早餐', '面食', '饮品', '素食', '便当'],
    titleFields: ['dishName'],
    fields: [
      { key: 'dishName', type: 'text', required: true, max: 120 },
      { key: 'categoryPath', type: 'path', max: 3, facet: 'category' },
      { key: 'cuisine', type: 'enum', options: ['chinese', 'japanese', 'korean', 'western', 'southeast_asian', 'other'], facet: 'region' },
      { key: 'servings', type: 'number', min: 1, max: 100 },
      { key: 'prepMinutes', type: 'number', min: 0, max: 1440 },
      { key: 'cookMinutes', type: 'number', min: 0, max: 1440 },
      { key: 'difficulty', type: 'enum', options: ['easy', 'medium', 'hard'] },
      { key: 'photoTips', type: 'longtext', max: 500 },
      // 每条一行"食材 用量"，如"鸡蛋 3 个"
      { key: 'ingredients', type: 'tags', max: 60 },
      { key: 'tools', type: 'tags', max: 20 },
      { key: 'tags', type: 'tags', max: 40 },
    ],
  },
  {
    key: 'travel',
    enabled: true,
    categoryHints: ['日本', '韩国', '台湾', '东南亚', '欧洲', '美洲', '国内'],
    titleFields: ['placeName'],
    fields: [
      { key: 'placeName', type: 'text', required: true, max: 160 },
      // 国家 > 城市 > 区域
      { key: 'categoryPath', type: 'path', max: 4, facet: 'category' },
      { key: 'placeType', type: 'enum', options: ['sight', 'food', 'hotel', 'shop', 'transport', 'other'], facet: 'brand' },
      { key: 'address', type: 'text', max: 300 },
      { key: 'openingHours', type: 'longtext', max: 500 },
      { key: 'ticketPrice', type: 'text', max: 200 },
      { key: 'transport', type: 'longtext', max: 1000 },
      { key: 'bestSeason', type: 'text', max: 100 },
      { key: 'mapUrl', type: 'url', max: 2048 },
      { key: 'tags', type: 'tags', max: 40 },
    ],
  },
];

export function getTemplate(key: unknown): TemplateDef | undefined {
  return typeof key === 'string' ? TEMPLATES.find((t) => t.key === key) : undefined;
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

function cleanList(v: unknown, maxItems: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    const s = cleanText(item, TEXT_ITEM_MAX);
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanUrl(v: unknown, max: number): string | null {
  const s = cleanText(v, max);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export type SanitizeResult = { ok: true; attrs: Record<string, unknown> } | { ok: false; error: string; field?: string };

/**
 * 按模板校验并清洗用户提交的属性。
 * - 未定义的键丢弃；只读字段从 existing 原样保留（用户传了也忽略）。
 * - 必填字段为空 → 报错。
 */
export function sanitizeAttrs(
  tpl: TemplateDef,
  input: unknown,
  existing?: Record<string, unknown> | null
): SanitizeResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: '属性必须是对象。' };
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const f of tpl.fields) {
    if (f.readonly) {
      if (existing && existing[f.key] !== undefined) out[f.key] = existing[f.key];
      continue;
    }
    const v = src[f.key];
    let val: unknown = null;
    switch (f.type) {
      case 'text':
      case 'longtext':
        val = cleanText(v, f.max ?? 500);
        break;
      case 'url':
        val = cleanUrl(v, f.max ?? 2048);
        break;
      case 'number': {
        const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
        if (Number.isFinite(n)) {
          if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
            return { ok: false, error: `${f.key} 超出范围。`, field: f.key };
          }
          val = n;
        }
        break;
      }
      case 'enum':
        val = typeof v === 'string' && f.options?.includes(v) ? v : null;
        break;
      case 'multi':
        val = Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && f.options?.includes(x)))] : [];
        break;
      case 'tags':
      case 'path':
        val = cleanList(v, f.max ?? 30);
        break;
    }
    const empty = val === null || (Array.isArray(val) && val.length === 0);
    if (f.required && empty) return { ok: false, error: `${f.key} 必填。`, field: f.key };
    out[f.key] = val;
  }
  return { ok: true, attrs: out };
}

export type Facets = {
  facetCategory: string | null;
  facetBrand: string | null;
  facetRegion: string | null;
  facetScore: number | null;
};

/** 分类路径段之间的分隔符。段内若含 "/" 会被替换，保证前缀匹配不串层。 */
export const PATH_SEP = '/';

/** 从属性派生筛选列。facetScore 是 0–1 归一化评分（导入数据 rating/bestRating）。 */
export function deriveFacets(tpl: TemplateDef | undefined, attrs: Record<string, any> | null | undefined): Facets {
  const empty: Facets = { facetCategory: null, facetBrand: null, facetRegion: null, facetScore: null };
  if (!tpl || !attrs) return empty;
  const pick = (facet: FieldDef['facet']) => tpl.fields.find((f) => f.facet === facet)?.key;
  const catKey = pick('category');
  const brandKey = pick('brand');
  const regionKey = pick('region');

  const path = catKey && Array.isArray(attrs[catKey]) ? (attrs[catKey] as unknown[]) : [];
  const segs = path.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim().split(PATH_SEP).join('／'));
  const brand = brandKey && typeof attrs[brandKey] === 'string' ? (attrs[brandKey] as string).trim() : '';
  const region = regionKey && typeof attrs[regionKey] === 'string' ? (attrs[regionKey] as string).trim() : '';
  const rating = Number(attrs.rating);
  const best = Number(attrs.bestRating);

  return {
    facetCategory: segs.length ? segs.join(PATH_SEP) : null,
    facetBrand: brand ? brand.slice(0, 120) : null,
    facetRegion: region ? region.slice(0, 40) : null,
    facetScore: Number.isFinite(rating) && Number.isFinite(best) && best > 0 ? Math.min(1, Math.max(0, rating / best)) : null,
  };
}

/** 模板内容的标题（如 品牌 + 名称、菜名、地名）。没有任何标题字段时返回 null */
export function templateTitle(tpl: TemplateDef | undefined, attrs: Record<string, any> | null | undefined): string | null {
  if (!tpl || !attrs) return null;
  const parts = tpl.titleFields.map((k) => attrs[k]).filter((v) => typeof v === 'string' && v.trim());
  return parts.length ? parts.join(' ').slice(0, 300) : null;
}
