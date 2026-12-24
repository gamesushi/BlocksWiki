#!/usr/bin/env node
/**
 * 把 ingest 进来的产品条目批量设为客观词条（或还原）。
 *
 * 语义：`productAttrs` 非空的 Block 是产品目录数据 —— 它们是词条事实，不是"某个人的看法"。
 * 设为 objective 之后：
 *   · 退出全部信息流（首页三档）
 *   · 退出 Wiki 的主观评价槽位
 *   · 锁定编辑（只有管理员能改）
 *   · 仍然可以在 Wiki 页、话题页、搜索、频道、直接链接里看到
 *
 * **完全可逆**：`--revert` 把它们改回 subjective + 解锁，回到跑之前的状态。
 *
 * 用法（**必须先停掉 Strapi**，否则抢 SQLite 写锁）：
 *   node scripts/set-product-stance.mjs --dry-run
 *   node scripts/set-product-stance.mjs
 *   node scripts/set-product-stance.mjs --revert
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DB_PATH = resolve(HERE, '../api/.tmp/data.db');
const require = createRequire(resolve(HERE, '../api/package.json'));
const Database = require('better-sqlite3');

const argv = process.argv.slice(2);
const REVERT = argv.includes('--revert');
const DRY = argv.includes('--dry-run');

if (!existsSync(DB_PATH)) {
  console.error(`找不到数据库：${DB_PATH}`);
  process.exit(1);
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

const target = REVERT ? 'subjective' : 'objective';
const locked = REVERT ? 0 : 1;

const before = db
  .prepare('SELECT stance, COUNT(*) c FROM blocks WHERE product_attrs IS NOT NULL GROUP BY stance')
  .all();
const totalProducts = db
  .prepare('SELECT COUNT(*) c FROM blocks WHERE product_attrs IS NOT NULL')
  .get().c;
const willChange = db
  .prepare('SELECT COUNT(*) c FROM blocks WHERE product_attrs IS NOT NULL AND stance != ?')
  .get(target).c;

console.log(`数据库：${DB_PATH}`);
console.log(`动作：${REVERT ? '还原为 subjective' : '设为 objective'}${DRY ? '（试运行）' : ''}`);
console.log(`产品条目总数：${totalProducts}`);
console.log(`当前分布：${JSON.stringify(before)}`);
console.log(`本次将改动：${willChange} 条\n`);

if (DRY) {
  const feedAfter = db
    .prepare(
      `SELECT COUNT(*) c FROM blocks WHERE COALESCE(hidden,0)=0 AND (product_attrs IS NULL) AND stance='subjective'`
    )
    .get().c;
  console.log(`执行后信息流里剩余的主观内容约：${feedAfter} 条`);
  db.close();
  process.exit(0);
}

const info = db
  .prepare('UPDATE blocks SET stance = ?, locked = ? WHERE product_attrs IS NOT NULL AND (stance != ? OR locked != ?)')
  .run(target, locked, target, locked);
console.log(`已更新 ${info.changes} 条`);

const after = db
  .prepare('SELECT stance, locked, COUNT(*) c FROM blocks WHERE product_attrs IS NOT NULL GROUP BY stance, locked')
  .all();
console.log(`改后分布：${JSON.stringify(after)}`);

const feedCount = db
  .prepare(`SELECT COUNT(*) c FROM blocks WHERE COALESCE(hidden,0)=0 AND stance='subjective'`)
  .get().c;
console.log(`\n信息流可见的主观内容：${feedCount} 条`);
console.log('提示：重启 Strapi 让 rankScore 重算跟上（客观词条不再参与评价槽位排序）。');

db.close();
