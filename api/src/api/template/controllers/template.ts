/**
 * 分类模板控制器。facets 直接用 SQL 在派生列上 GROUP BY（都有索引），
 * 11 万行量级一次聚合在几十毫秒内；结果每个参数组合缓存 5 分钟。
 */
import { TEMPLATES, getTemplate, PATH_SEP } from '../../../utils/templates';

type FacetResult = {
  category: string | null;
  total: number;
  children: { name: string; path: string; count: number }[];
  brands: { name: string; count: number }[];
  regions: { name: string; count: number }[];
};

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: FacetResult }>();

/** 分类前缀条件：本身，或以 "本身/" 开头（用范围比较代替 LIKE，才能走索引） */
function categoryClause(category: string | null): { sql: string; params: string[] } {
  if (!category) return { sql: '', params: [] };
  return {
    sql: ` AND (facet_category = ? OR (facet_category >= ? AND facet_category < ?))`,
    // '/' 的下一个字符是 '0'
    params: [category, category + PATH_SEP, category + '0'],
  };
}

export default {
  async list() {
    return {
      data: TEMPLATES.filter((t) => t.enabled).map((t) => ({
        key: t.key,
        titleFields: t.titleFields,
        categoryHints: t.categoryHints ?? [],
        fields: t.fields,
      })),
    };
  },

  async facets(ctx: any) {
    const tpl = getTemplate(ctx.params.key);
    if (!tpl || !tpl.enabled) return ctx.notFound();
    const rawCat = typeof ctx.query.category === 'string' ? ctx.query.category.trim() : '';
    const category = rawCat ? rawCat.slice(0, 300) : null;
    const brand = typeof ctx.query.brand === 'string' && ctx.query.brand.trim() ? ctx.query.brand.trim().slice(0, 120) : null;
    const region = typeof ctx.query.region === 'string' && ctx.query.region.trim() ? ctx.query.region.trim().slice(0, 40) : null;

    const cacheKey = JSON.stringify([tpl.key, category, brand, region]);
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_MS) return { data: hit.value };

    const knex = strapi.db.connection;
    const cat = categoryClause(category);
    // 公开可见的条件：未下架。只有审核为客观词条的单品计入目录。
    const base = `FROM blocks WHERE template_key = ? AND stance = 'objective' AND (hidden IS NULL OR hidden = 0)`;
    const withFilters = (skip: 'brand' | 'region' | 'category' | null) => {
      let sql = base;
      const params: string[] = [tpl.key];
      if (skip !== 'category') {
        sql += cat.sql;
        params.push(...cat.params);
      }
      if (brand && skip !== 'brand') {
        sql += ' AND facet_brand = ?';
        params.push(brand);
      }
      if (region && skip !== 'region') {
        sql += ' AND facet_region = ?';
        params.push(region);
      }
      return { sql, params };
    };

    const all = withFilters(null);
    const totalRow: any = await knex.raw(`SELECT COUNT(*) AS n ${all.sql}`, all.params);
    const total = Number((Array.isArray(totalRow) ? totalRow[0] : totalRow)?.n ?? 0);

    // 子分类：取当前分类下所有完整路径的计数，再在内存里按"下一段"汇总（路径种类只有几百个）
    const paths: any[] = await knex.raw(
      `SELECT facet_category AS p, COUNT(*) AS n ${all.sql} AND facet_category IS NOT NULL GROUP BY facet_category`,
      all.params
    );
    const depth = category ? category.split(PATH_SEP).length : 0;
    const childMap = new Map<string, number>();
    for (const row of paths) {
      const segs = String(row.p).split(PATH_SEP);
      if (segs.length <= depth) continue;
      const childPath = segs.slice(0, depth + 1).join(PATH_SEP);
      childMap.set(childPath, (childMap.get(childPath) ?? 0) + Number(row.n));
    }
    const children = [...childMap.entries()]
      .map(([path, count]) => ({ name: path.split(PATH_SEP).pop() as string, path, count }))
      .sort((a, b) => b.count - a.count);

    // 品牌、地区：各自不受自身筛选影响（选了某品牌后仍能看到其他品牌的数量）
    const b = withFilters('brand');
    const brandRows: any[] = await knex.raw(
      `SELECT facet_brand AS name, COUNT(*) AS n ${b.sql} AND facet_brand IS NOT NULL GROUP BY facet_brand ORDER BY n DESC LIMIT 60`,
      b.params
    );
    const r = withFilters('region');
    const regionRows: any[] = await knex.raw(
      `SELECT facet_region AS name, COUNT(*) AS n ${r.sql} AND facet_region IS NOT NULL GROUP BY facet_region ORDER BY n DESC`,
      r.params
    );

    const value: FacetResult = {
      category,
      total,
      children,
      brands: brandRows.map((x) => ({ name: x.name, count: Number(x.n) })),
      regions: regionRows.map((x) => ({ name: x.name, count: Number(x.n) })),
    };
    if (cache.size > 500) cache.clear();
    cache.set(cacheKey, { at: Date.now(), value });
    return { data: value };
  },
};
