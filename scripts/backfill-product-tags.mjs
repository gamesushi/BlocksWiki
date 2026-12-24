#!/usr/bin/env node
/**
 * 把 Block.productAttrs 里的分类物化成真实 Tag 行 + block↔tag 关系。
 *
 * 为什么需要：Wiki 的评价槽位、话题流、热门话题榜都按 Tag 取内容，而 ingest 进来的
 * 十一万条产品数据把分类留在了 productAttrs 这个 JSON 字段里，从没变成过 Tag 行。
 * 不回填的话，这些功能在真实数据上是空的。
 *
 * 默认只回填 categoryPath（226 个分类 / 约 32 万条关系行）—— 它们是真正的"类别"
 * （蜜粉、精华液、面膜），正是 Wiki 词条页对应的粒度。
 *
 * productAttrs.tags 那 1289 个是**属性刻面**不是话题（保湿 5.4 万条、滋润 3.7 万条），
 * 全量回填会多出 120 万条关系行，并且让热门话题榜被"保湿"这种词淹没，
 * 所以默认不做；确实要的话用 --attrs，并靠 --min/--max 掐掉长尾和巨型刻面。
 *
 * 幂等：tag 按 name 复用；关系行靠 blocks_tags_lnk 上的 (block_id, tag_id) 唯一索引
 * 走 INSERT OR IGNORE。重复跑不会产生重复数据，可以中断后再跑。
 *
 * 用法（**必须先停掉 Strapi**，否则抢 SQLite 写锁）：
 *   node scripts/backfill-product-tags.mjs                     # 只回填分类
 *   node scripts/backfill-product-tags.mjs --attrs             # additionally 属性标签
 *   node scripts/backfill-product-tags.mjs --attrs --min 50 --max 20000
 *   node scripts/backfill-product-tags.mjs --dry-run           # 只统计不写
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DB_PATH = resolve(HERE, '../api/.tmp/data.db');

// better-sqlite3 装在 api/ 下（Strapi 的依赖），从这里按路径取，
// 免得为了一个一次性脚本在仓库根再装一份原生模块
const require = createRequire(resolve(HERE, '../api/package.json'));
const Database = require('better-sqlite3');

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? Number(argv[i + 1]) : d;
};

const OPTS = {
  attrs: has('--attrs'),
  dryRun: has('--dry-run'),
  min: val('--min', 30), // 少于这个数的属性标签不建（长尾噪声）
  max: val('--max', 25000), // 多于这个数的属性标签不建（巨型刻面，当话题没意义）
};

if (!existsSync(DB_PATH)) {
  console.error(`找不到数据库：${DB_PATH}`);
  process.exit(1);
}

/** 与 api/src/api/tag/content-types/tag/lifecycles.ts 的 slugify 保持一致（兼容中文） */
function slugify(input) {
  const base = String(input ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9一-龥]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 255);
  return base || 'tag';
}

/** Strapi v5 的 documentId 形状：24 位小写字母数字 */
function documentId() {
  return randomBytes(16).toString('hex').slice(0, 24);
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

console.log(`数据库：${DB_PATH}`);
console.log(`模式：${OPTS.dryRun ? '试运行（不写入）' : '写入'}｜属性标签：${OPTS.attrs ? `开（${OPTS.min}–${OPTS.max}）` : '关'}\n`);

// ── 1. 扫描：统计每个候选标签覆盖哪些 block ────────────────────────────────
const rows = db.prepare('SELECT id, product_attrs FROM blocks WHERE product_attrs IS NOT NULL').all();
console.log(`扫描 ${rows.length} 条带 productAttrs 的 Block…`);

/** tagName -> Set<blockId> */
const coverage = new Map();
const addCoverage = (name, blockId) => {
  const clean = String(name).trim();
  if (!clean || clean.length > 120) return;
  let set = coverage.get(clean);
  if (!set) coverage.set(clean, (set = new Set()));
  set.add(blockId);
};

for (const r of rows) {
  let p;
  try {
    p = JSON.parse(r.product_attrs);
  } catch {
    continue;
  }
  if (Array.isArray(p?.categoryPath)) for (const c of p.categoryPath) addCoverage(c, r.id);
  if (OPTS.attrs && Array.isArray(p?.tags)) for (const t of p.tags) addCoverage(t, r.id);
}

// 属性标签开启时，按频次掐掉长尾与巨型刻面；分类一律保留
let candidates = [...coverage.entries()];
if (OPTS.attrs) {
  const before = candidates.length;
  candidates = candidates.filter(([, set]) => set.size >= OPTS.min && set.size <= OPTS.max);
  console.log(`按频次过滤：${before} → ${candidates.length} 个标签`);
}

const totalLinks = candidates.reduce((n, [, set]) => n + set.size, 0);
console.log(`候选标签 ${candidates.length} 个，关系行 ${totalLinks} 条\n`);

if (OPTS.dryRun) {
  const top = candidates.sort((a, b) => b[1].size - a[1].size).slice(0, 20);
  console.log('覆盖量 Top20：');
  for (const [name, set] of top) console.log(`  ${String(set.size).padStart(6)}  ${name}`);
  db.close();
  process.exit(0);
}

// ── 2. 建 Tag 行（按 name 复用已有的）────────────────────────────────────
const existingTags = new Map(db.prepare('SELECT id, name FROM tags').all().map((t) => [t.name, t.id]));
const usedSlugs = new Set(db.prepare('SELECT slug FROM tags').all().map((t) => t.slug));

const insertTag = db.prepare(
  `INSERT INTO tags (document_id, name, slug, block_count, created_at, updated_at, published_at)
   VALUES (?, ?, ?, 0, ?, ?, ?)`
);

let createdTags = 0;
const now = Date.now();
const tagIdByName = new Map(existingTags);

db.transaction(() => {
  for (const [name] of candidates) {
    if (tagIdByName.has(name)) continue;
    // slug 撞车时加后缀 —— name 是唯一的，slug 只用于 URL
    let slug = slugify(name);
    if (usedSlugs.has(slug)) {
      let n = 2;
      while (usedSlugs.has(`${slug}-${n}`)) n++;
      slug = `${slug}-${n}`;
    }
    usedSlugs.add(slug);
    const info = insertTag.run(documentId(), name, slug, now, now, now);
    tagIdByName.set(name, info.lastInsertRowid);
    createdTags++;
  }
})();
console.log(`新建 Tag ${createdTags} 个（复用已有 ${candidates.length - createdTags} 个）`);

// ── 3. 建关系行（唯一索引兜底幂等）──────────────────────────────────────
// tag_ord / block_ord 是 Strapi 维护的排序列。这里按"该 block 的第几个标签"
// 与"该 tag 下的第几个 block"填，跟 Strapi 自己写的形状一致。
const insertLink = db.prepare(
  `INSERT OR IGNORE INTO blocks_tags_lnk (block_id, tag_id, tag_ord, block_ord) VALUES (?, ?, ?, ?)`
);
const existingOrd = new Map(
  db
    .prepare('SELECT tag_id, MAX(block_ord) AS m FROM blocks_tags_lnk GROUP BY tag_id')
    .all()
    .map((r) => [r.tag_id, r.m ?? 0])
);
const tagOrdByBlock = new Map(
  db
    .prepare('SELECT block_id, MAX(tag_ord) AS m FROM blocks_tags_lnk GROUP BY block_id')
    .all()
    .map((r) => [r.block_id, r.m ?? 0])
);

let linked = 0;
let processed = 0;
const BATCH = 20000;
let pending = [];

const flush = db.transaction((items) => {
  for (const [blockId, tagId, tagOrd, blockOrd] of items) {
    const info = insertLink.run(blockId, tagId, tagOrd, blockOrd);
    if (info.changes > 0) linked++;
  }
});

for (const [name, set] of candidates) {
  const tagId = tagIdByName.get(name);
  let blockOrd = existingOrd.get(tagId) ?? 0;
  for (const blockId of set) {
    const tagOrd = (tagOrdByBlock.get(blockId) ?? 0) + 1;
    tagOrdByBlock.set(blockId, tagOrd);
    blockOrd++;
    pending.push([blockId, tagId, tagOrd, blockOrd]);
    if (pending.length >= BATCH) {
      flush(pending);
      processed += pending.length;
      pending = [];
      process.stdout.write(`\r  写入关系行 ${processed}/${totalLinks}…`);
    }
  }
  existingOrd.set(tagId, blockOrd);
}
if (pending.length) {
  flush(pending);
  processed += pending.length;
}
process.stdout.write(`\r  写入关系行 ${processed}/${totalLinks} 完成\n`);
console.log(`新增关系行 ${linked} 条（其余已存在，被唯一索引忽略）`);

// ── 4. 重算 blockCount（与 bootstrap 用的是同一条 SQL）────────────────────
db.prepare(
  `UPDATE tags SET block_count = (SELECT COUNT(*) FROM blocks_tags_lnk l WHERE l.tag_id = tags.id)`
).run();

const top = db
  .prepare('SELECT name, block_count FROM tags WHERE block_count > 0 ORDER BY block_count DESC LIMIT 15')
  .all();
console.log('\n热门话题 Top15：');
for (const t of top) console.log(`  ${String(t.block_count).padStart(6)}  ${t.name}`);

const stats = db.prepare('SELECT COUNT(*) c FROM tags').get();
const linkStats = db.prepare('SELECT COUNT(*) c FROM blocks_tags_lnk').get();
console.log(`\n完成：tags ${stats.c} 个，关系行 ${linkStats.c} 条`);
console.log('提示：重启 Strapi 会再跑一次 blockCount 回填（幂等），不影响结果。');

db.close();
