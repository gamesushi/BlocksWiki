/**
 * dedup-blocks.mjs — 清理重复 Block（按 source_url 去重）
 *
 * 问题：
 *   - japaholic 同一 URL 拆成 42 个 block
 *   - fetnet/OLIVE YOUNG 16 个 block 共享同一 URL
 *   - cosme 产品因旧(8/tag)+新(51/tag)两轮 ingest 产生 ~53 个重复
 *
 * 策略：
 *   1. 按 source_url 分组，每组保留"最佳"一个（有 product_attrs > 最新更新）
 *   2. 把待删 block 的 connections 迁移到保留 block 上
 *   3. 把待删 block 的 incoming links 迁移到保留 block
 *   4. 把待删 block 的 tags 合并到保留 block
 *   5. 删除待删 block 的关联行 + block 本体
 *
 * 用法：
 *   node dedup-blocks.mjs [--dry-run] [--db path/to/data.db]
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dbIdx = args.indexOf('--db');
const dbPath = dbIdx >= 0 ? args[dbIdx + 1] : '/Users/hebeihang/DEV/sns/blockswiki/api/.tmp/data.db';

console.log(`=== Block Dedup === ${dryRun ? '[DRY RUN]' : '[LIVE]'} DB: ${dbPath}\n`);

const db = new DatabaseSync(dbPath);

// ── 1. 找出所有重复 sourceUrl 的 block 组 ──
const dupGroups = db.prepare(`
  SELECT source_url, GROUP_CONCAT(id) as ids, GROUP_CONCAT(document_id) as doc_ids,
         COUNT(*) as cnt,
         SUM(CASE WHEN product_attrs IS NOT NULL AND product_attrs != '' AND product_attrs != 'null' THEN 1 ELSE 0 END) as has_pa
  FROM blocks
  WHERE source_url IS NOT NULL AND source_url != ''
  GROUP BY source_url HAVING cnt > 1
  ORDER BY cnt DESC
`).all();

console.log(`发现 ${dupGroups.length} 组重复 sourceUrl，涉及 ${dupGroups.reduce((s, g) => s + g.cnt, 0)} 个多余 block\n`);

if (dupGroups.length === 0) {
  console.log('✅ 无重复，无需清理');
  db.close();
  process.exit(0);
}

// ── 2. 对每组决定保留哪个 block ──
const plan = []; // { keepId, deleteIds[], sourceUrl }

for (const g of dupGroups) {
  const ids = g.ids.split(',').map(Number);

  // 策略：优先留有 product_attrs 的；其次留最新 updated_at 的
  const placeholders = ids.map(() => '?').join(',');
  const row = db.prepare(`
    SELECT id, document_id,
           CASE WHEN product_attrs IS NOT NULL AND product_attrs != '' AND product_attrs != 'null' THEN 1 ELSE 0 END as has_pa,
           datetime(updated_at) as updated
    FROM blocks WHERE id IN (${placeholders})
    ORDER BY has_pa DESC, updated_at DESC
    LIMIT 1
 `).get(...ids);

  const keepId = row.id;
  const deleteIds = ids.filter(id => id !== keepId);

  plan.push({ keepId, deleteIds, sourceUrl: g.source_url, cnt: g.cnt });
}

const totalToDelete = plan.reduce((s, p) => s + p.deleteIds.length, 0);
console.log(`计划：保留 ${plan.length} 个唯一 block，删除 ${totalToDelete} 个重复\n`);

// ── 3. 执行或预览 ──
if (dryRun) {
  console.log('--- DRY RUN 计划 ---\n');
  for (const p of plan.slice(0, 15)) {
    console.log(`  [${p.sourceUrl.slice(0, 70)}]`);
    console.log(`    保留 #${p.keepId} | 删除 #${p.deleteIds.join(', #')} (${p.cnt}-1=${p.deleteIds.length} 个冗余)`);
  }
  if (plan.length > 15) console.log(`  ... 还有 ${plan.length - 15} 组`);
  console.log('\n去掉 --dry-run 执行实际清理');
  db.close();
  process.exit(0);
}

// ── LIVE 执行（包裹在事务中） ──
let migratedConns = 0;
let migratedIncoming = 0;
let mergedTags = 0;

db.exec('BEGIN TRANSACTION');

try {
  for (const p of plan) {
    const delPlaceholders = p.deleteIds.map(() => '?').join(', ');

    // 3a. 迁移 connections_block_lnk：把指向删除 block 的连接改到保留 block
    const stmtConns = db.prepare(
      `UPDATE connections_block_lnk SET block_id = ? WHERE block_id IN (${delPlaceholders})`
    );
    stmtConns.run(p.keepId, ...p.deleteIds);
    migratedConns += stmtConns.changes;

    // 3b. 迁移 connections_target_block_lnk：反链也迁移
    const stmtIncoming = db.prepare(
      `UPDATE connections_target_block_lnk SET block_id = ? WHERE block_id IN (${delPlaceholders})`
    );
    stmtIncoming.run(p.keepId, ...p.deleteIds);
    migratedIncoming += stmtIncoming.changes;

    // 3c. 合并 tags：把删除 block 的标签加到保留 block 上（去重）
    const existingTags = new Set(
      db.prepare('SELECT tag_id FROM blocks_tags_lnk WHERE block_id = ?').all(p.keepId).map(r => r.tag_id)
    );
    for (const delId of p.deleteIds) {
      const tagRows = db.prepare('SELECT tag_id FROM blocks_tags_lnk WHERE block_id = ?').all(delId);
      for (const tr of tagRows) {
        if (!existingTags.has(tr.tag_id)) {
          db.prepare('INSERT OR IGNORE INTO blocks_tags_lnk (block_id, tag_id, block_ord) VALUES (?, ?, 0)')
            .run(p.keepId, tr.tag_id);
          existingTags.add(tr.tag_id);
          mergedTags++;
        }
      }
    }

    // 3d. 删除删除 block 的关联行
    db.prepare(`DELETE FROM blocks_tags_lnk WHERE block_id IN (${delPlaceholders})`).run(...p.deleteIds);
    try { db.prepare(`DELETE FROM comments_block_lnk WHERE block_id IN (${delPlaceholders})`).run(...p.deleteIds); } catch (_) {}

    // 3e. 删除 block 本体
    db.prepare(`DELETE FROM blocks WHERE id IN (${delPlaceholders})`).run(...p.deleteIds);
  }

  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

// ── 4. 验证结果 ──
const afterBlocks = db.prepare('SELECT COUNT(*) as c FROM blocks').get().c;
const afterUnique = db.prepare(
  "SELECT COUNT(DISTINCT source_url) as c FROM blocks WHERE source_url IS NOT NULL AND source_url != ''"
).get().c;
const remainingDups = db.prepare(`
  SELECT COUNT(*) as c FROM (
    SELECT source_url FROM blocks WHERE source_url IS NOT NULL AND source_url != ''
    GROUP BY source_url HAVING COUNT(*) > 1
  )
`).get().c;

console.log('=== 清理完成 ===');
console.log(`  删除重复 block:     ${totalToDelete}`);
console.log(`  迁移 connections:   ${migratedConns} 行`);
console.log(`  迁移反链:          ${migratedIncoming} 行`);
console.log(`  合并 tags:          ${mergedTags} 条`);
console.log(`  剩余 block 总数:    ${afterBlocks}（之前 457）`);
console.log(`  唯一 source_url:     ${afterUnique}`);
console.log(`  残留重复组:         ${remainingDups}`);

if (remainingDups > 0) {
  console.log('\n⚠️ 仍有残留重复！');
} else {
  console.log('\n✅ 所有重复已清除');
}

db.close();
