#!/usr/bin/env node
/**
 * 恢复被「错分类清理」误删的频道连接。
 *
 * 背景：fix-miscategorized-connections.mjs 用「频道标题关键词」匹配 block 的
 * productAttrs.categoryPath，但「成分/功效」类频道（棉片、膠原蛋白、積雪草、玻尿酸、
 * 美白、抗老、B群、美容儀…）的 cosme 分类名里压根不含这些词，于是这些频道下
 * 正确的产品被当成错分类全部删除，导致频道变空。
 *
 * 本脚本：只针对「当前连接数为 0」的频道（= 被误清空），从各自的【旧数据文件】
 * （cosme_jp / cosme_kr，即 cosme 官方 /tags/{id} 页精选的对应产品，虽少但一定对）
 * 找回产品并重建连接。不动其它频道。
 *
 * 直接写 DB（Strapi 当前未运行），严格仿照 connection controller 的 connect()：
 *   pair_key = `${blockDocId}:${channelDocId}`
 *   维护 connections / connections_channel_lnk / connections_block_lnk
 *   刷新 channel.connection_count / block.connection_count
 *
 * 用法：
 *   node restore-empty-channels.mjs            # dry-run 预览
 *   node restore-empty-channels.mjs --fix      # 执行
 */
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import crypto from 'node:crypto';

const DB_PATH = `${process.cwd()}/api/.tmp/data.db`;
const OLD_DIRS = [
  `${process.env.HOME}/data/cosme_jp`,
  `${process.env.HOME}/data/cosme_kr`,
];
const FIX = process.argv.includes('--fix');

// Strapi v5 document_id 字符集（base57，避开易混字符）。生成 24 位唯一串。
const ALPHABET = '123456789abcdefghijkmnopqrstuvwxyz';
function genDocId(len = 24) {
  let s = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

function normTitle(t) {
  return (t || '').replace(/\s+/g, '').replace(/[\u3000]/g, '');
}

async function main() {
  if (!existsSync(DB_PATH)) {
    console.error('找不到 DB:', DB_PATH, '请在 blockswiki 项目根目录运行。');
    process.exit(1);
  }
  const db = new DatabaseSync(DB_PATH);

  // 1) 载入旧数据文件：title -> [blockSourceUrls]，并缓存 block 的 sourceUrl -> file
  const titleToSources = new Map();
  const allBlockSources = new Set();
  for (const dir of OLD_DIRS) {
    if (!existsSync(dir)) continue;
    const files = (await readdir(dir)).filter((f) => f.endsWith('.json') && f !== 'manifest.json');
    for (const f of files) {
      try {
        const data = JSON.parse(await readFile(`${dir}/${f}`, 'utf-8'));
        const title = data.channel?.title;
        const blocks = data.blocks ?? [];
        if (title) {
          if (!titleToSources.has(title)) titleToSources.set(title, new Set());
          for (const b of blocks) {
            const key = b.sourceUrl || (b.kind === 'product' ? [b.brand, b.name].join('|') : b.heading);
            if (key) {
              titleToSources.get(title).add(key);
              allBlockSources.add(key);
            }
          }
        }
      } catch (e) {
        console.warn(`跳过损坏文件 ${dir}/${f}:`, e.message);
      }
    }
  }
  console.log(`旧数据文件载入：${titleToSources.size} 个频道标题，共 ${allBlockSources.size} 个唯一产品 sourceKey。`);

  // 2) 找出连接数为 0 的频道
  const empty = db
    .prepare(
      `SELECT c.id, c.title, c.document_id,
        (SELECT COUNT(*) FROM connections_channel_lnk cl
         JOIN connections conn ON cl.connection_id = conn.id
         WHERE cl.channel_id = c.id) as n
       FROM channels c`
    )
    .all()
    .filter((r) => r.n === 0);
  console.log(`当前连接数为 0 的频道：${empty.length} 个\n`);

  // 3) 构建恢复计划：每个空频道 -> 旧数据里匹配的产品 -> DB 中存在的 block
  const plan = [];
  let restoredTotal = 0, skippedNoData = 0;
  for (const ch of empty) {
    const sources = titleToSources.get(ch.title) || titleToSources.get(normTitle(ch.title));
    if (!sources || sources.size === 0) {
      skippedNoData++;
      plan.push({ ch, sources: [], found: [], note: '旧数据中无此频道产品（跳过）' });
      continue;
    }
    // 在 DB 中按 sourceUrl 找 block
    const found = [];
    const placeholders = [...sources].map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT id, document_id, source_url FROM blocks WHERE source_url IN (${placeholders})`)
      .all(...sources);
    const bySrc = new Map(rows.map((r) => [r.source_url, r]));
    for (const s of sources) {
      const b = bySrc.get(s);
      if (b) found.push(b);
    }
    plan.push({ ch, sources: [...sources], found, note: '' });
    restoredTotal += found.length;
  }

  // 4) 预览
  console.log('=== 恢复计划 ===');
  for (const p of plan) {
    console.log(
      `#${p.ch.id} 「${p.ch.title.slice(0, 30)}」 → 旧数据 ${p.sources.length} 产品，DB 命中 ${p.found.length} 个` +
        (p.note ? `  [${p.note}]` : '')
    );
    if (p.found.length) {
      p.found.slice(0, 6).forEach((b) =>
        console.log(`     ↳ block #${b.id} ${b.source_url}`)
      );
      if (p.found.length > 6) console.log(`     … 其余 ${p.found.length - 6} 个`);
    }
  }
  console.log(`\n合计将恢复 ${restoredTotal} 条连接（旧数据缺失跳过 ${skippedNoData} 个频道）。`);

  if (!FIX) {
    console.log('\n[dry-run] 未写入。加 --fix 执行。');
    return;
  }

  // 5) 执行：仿 connection controller.connect()
  const now = Date.now();
  const insConn = db.prepare(
    `INSERT INTO connections (document_id, position, pair_key, created_at, updated_at, published_at, created_by_id, updated_by_id, locale, connector_name)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 'mei_seoulhaul')`
  );
  const insChLnk = db.prepare(
    `INSERT INTO connections_channel_lnk (connection_id, channel_id, connection_ord) VALUES (?, ?, ?)`
  );
  const insBlkLnk = db.prepare(
    `INSERT INTO connections_block_lnk (connection_id, block_id, connection_ord) VALUES (?, ?, ?)`
  );
  const updCh = db.prepare(`UPDATE channels SET connection_count = connection_count + 1, updated_at = ? WHERE id = ?`);
  const updBlk = db.prepare(`UPDATE blocks SET connection_count = connection_count + 1 WHERE id = ?`);
  const existsPair = db.prepare(`SELECT 1 FROM connections WHERE pair_key = ? LIMIT 1`);
  const cntConn = db.prepare(`SELECT COUNT(*) as c FROM connections WHERE pair_key LIKE ?`);

  let done = 0, skipped = 0;
  db.exec('BEGIN');
  try {
    for (const p of plan) {
      if (!p.found.length) continue;
      const channelDocId = p.ch.document_id;
      const basePos = cntConn.get(`${channelDocId}:%`).c;
      let ord = basePos;
      for (const b of p.found) {
        const pairKey = `${b.document_id}:${channelDocId}`;
        if (existsPair.get(pairKey)) {
          skipped++;
          continue;
        }
        let docId;
        do {
          docId = genDocId();
        } while (db.prepare('SELECT 1 FROM connections WHERE document_id = ?').get(docId));
        ord += 1;
        insConn.run(docId, ord, pairKey, now, now, now);
        const connId = db.prepare('SELECT last_insert_rowid() as id').get().id;
        insChLnk.run(connId, p.ch.id, 1);
        insBlkLnk.run(connId, b.id, 1);
        updCh.run(now, p.ch.id);
        updBlk.run(b.id);
        done++;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    console.error('执行失败，已回滚：', e.message);
    process.exit(1);
  }
  console.log(`\n[已执行] 新增连接 ${done} 条，跳过已存在 ${skipped} 条。`);

  // 6) 验证
  const after = db
    .prepare(
      `SELECT c.id, c.title,
        (SELECT COUNT(*) FROM connections_channel_lnk cl JOIN connections conn ON cl.connection_id = conn.id WHERE cl.channel_id = c.id) as n
       FROM channels c WHERE c.id IN (${empty.map((e) => e.id).join(',')})`
    )
    .all();
  console.log('\n=== 恢复后状态 ===');
  after.forEach((r) => console.log(`  #${r.id} 「${r.title.slice(0, 28)}」 → ${r.n} 个产品`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
