#!/usr/bin/env node
/**
 * fix-miscategorized-connections.mjs
 *
 * 修复 cosme ingest 产生的错分类连接问题：
 *   /products?tag_id={父tag} 返回所有子标签产品，导致每个频道连了 50+ 产品，
 *   其中 90% 不属于该频道分类。
 *
 * 原则：只删 connection（channel↔block 关系），不删 block 本身。
 *
 * 用法：
 *   node fix-miscategorized-connections.mjs          # dry-run（预览）
 *   node fix-miscategorized-connections.mjs --fix     # 执行清理
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const PROJECT_ROOT = `${DIR}/..`;
const DB_PATH = `${PROJECT_ROOT}/api/.tmp/data.db`;
const DRY_RUN = !process.argv.includes('--fix');

// ── 从频道标题提取分类关键词 ──
function extractKeyword(title) {
  // 格式1: 「日本眉筆」綜合美妝資訊 | ... → "眉筆"
  const m = title.match(/「([^」]+)/);
  if (m) {
    return m[1].replace(/^(日本|韓國)/, ''); // "日本眉筆" → "眉筆"
  }
  // 格式2: 韓國 OLIVE YOUNG 掃貨指南... → 无关键词（跳过）
  // 格式3: 日本必買藥妝美妝40選！... → 无关键词（跳过）
  return null;
}

// ── 宽容匹配：处理多词关键词、层级关系、近义词 ──
function categoryMatches(keyword, categoryPathJSON) {
  if (!keyword || !categoryPathJSON) return false;
  try {
    const path = JSON.parse(categoryPathJSON);
    const catStr = Array.isArray(path) ? path.join(',') : '';
    // 精确匹配关键词出现在路径中
    if (catStr.includes(keyword)) return true;

    // 特殊规则1：宽泛父类别（不过滤）
    const broadMap = {
      '美妝': true, '美妆': true,   // 美妆 = 全部接受
      '彩妝': true, '彩妆': true,   // 彩妆 = 接受所有彩妆子类
      '保養': true, '保养': true,   // 护肤 = 接受所有保养子类
    };
    if (broadMap[keyword]) return true;

    // 特殊规则2：层级关系（关键词是子类，接受父类；或反之）
    // 格式: keyword => [acceptable alternatives that cover it]
    const hierarchyMap = {
      '洗髮精': ['洗髮', '洗髮乳'],          // 洗发精属于洗发大类
      '洗面乳': ['洗臉', '洗顏慕斯', '洗顏粉'], // 洁面的各种形式
      '護唇膏': ['唇膏', '唇彩', '唇釉'],       // 护唇=唇部护理总称
      '卸妝膏': ['卸妝', '卸妝霜', '卸妝水', '卸妝油'],
      '去角質': ['去角質'],
      '染髮': ['染髮'],
      '素顏霜': ['隔離霜', '妝前'],           // 素颜霜≈妆前
      '睫毛膏': ['睫毛'],
      '眉筆': ['眉彩', '眉'],                  // 眉笔属于眉彩
      '眼線': ['眼線筆', '眼線液'],
      '腮紅': ['腮红'],
      '蜜粉': ['散粉', '定妝'],
      '香氛': ['香水', '香水香精', '淡香精', '香水香氛'],
      '化妝水': ['化妆水'],
      '乳液': ['乳霜', '凝露'],
      '防曬': ['防曬乳', '防曬霜', '臉部防曬', '身體防曬'],
      '面膜': ['保養面膜'],
      '氣墊': ['氣墊粉餅', '氣墊粉底'],
      '粉底液': ['粉底', '其它粉底'],
      '眼影': ['眼影盤'],
    };
    const altKeywords = hierarchyMap[keyword];
    if (altKeywords) {
      for (const alt of altKeywords) {
        if (catStr.includes(alt)) return true;
      }
    }

    // 特殊规则3：反向——如果 categoryPath 的最后一级包含关键词的一部分
    // 如 keyword="玻尿酸保養" 而 cat 包含 "保養"，也算匹配（宽泛成分频道）
    if (keyword.length >= 3) {
      for (const seg of path) {
        if (keyword.includes(seg) || seg.includes(keyword)) return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

function main() {
  console.error(`=== 错分类连接清理${DRY_RUN ? ' [DRY-RUN]' : ''} ===`);
  const db = new DatabaseSync(DB_PATH);

  // 1. 获取所有频道
  const channels = db.prepare('SELECT id, title, document_id, connection_count FROM channels ORDER BY id').all();
  console.error(`共 ${channels.length} 个频道\n`);

  let totalChecked = 0;
  let totalRemoved = 0;
  let totalKept = 0;
  let skippedChannels = 0;
  const removalLog = [];

  for (const ch of channels) {
    const kw = extractKeyword(ch.title);
    if (!kw) {
      skippedChannels++;
      continue; // 跳过无分类关键词的频道（OLIVE YOUNG、必買藥妝等）
    }

    // 查询该频道的所有连接及 block 的 categoryPath
    const rows = db.prepare(`
      SELECT conn.id AS conn_id, bl.block_id, b.id AS block_pk,
             json_extract(b.product_attrs, '$.categoryPath') as cat_path
      FROM connections_channel_lnk cl
      JOIN connections conn ON cl.connection_id = conn.id
      JOIN connections_block_lnk bl ON bl.connection_id = conn.id
      JOIN blocks b ON bl.block_id = b.id
      WHERE cl.channel_id = ?
      ORDER BY conn.id
    `).all(ch.id);

    if (!rows.length) continue;

    const toRemove = [];
    const toKeep = [];

    for (const r of rows) {
      totalChecked++;
      if (categoryMatches(kw, r.cat_path)) {
        toKeep.push(r);
      } else {
        toRemove.push(r);
      }
    }

    if (toRemove.length > 0) {
      removalLog.push({
        channelId: ch.id,
        channelTitle: ch.title.replace(/\|/g, '| ').slice(0, 45),
        keyword: kw,
        removed: toRemove.length,
        kept: toKeep.length,
        sampleRemoved: toRemove.slice(0, 3).map(r => ({
          blockId: r.block_pk,
          catPath: r.cat_path?.slice(0, 60),
        })),
      });

      if (!DRY_RUN) {
        // 删除错分类的 connections（级联删除 join table 记录）
        const connIdsToRemove = toRemove.map(r => r.conn_id);
        for (const connId of connIdsToRemove) {
          db.prepare('DELETE FROM connections_channel_lnk WHERE connection_id = ?').run(connId);
          db.prepare('DELETE FROM connections_block_lnk WHERE connection_id = ?').run(connId);
          db.prepare('DELETE FROM connections_target_block_lnk WHERE connection_id = ?').run(connId);
          db.prepare('DELETE FROM connections_connector_lnk WHERE connection_id = ?').run(connId);
          db.prepare('DELETE FROM connections_content_channel_lnk WHERE connection_id = ?').run(connId);
          db.prepare('DELETE FROM connections WHERE id = ?').run(connId);
        }

        // 更新频道的 connection_count
        const newCount = ch.connection_count - toRemove.length;
        db.prepare("UPDATE channels SET connection_count = ?, updated_at = datetime('now') WHERE id = ?")
          .run(newCount >= 0 ? newCount : 0, ch.id);
      }

      totalRemoved += toRemove.length;
    }
    totalKept += toKeep.length;
  }

  // 输出报告
  console.error(`\n${'━'.repeat(60)}`);
  console.error(`检查了 ${totalChecked} 条连接`);
  console.error(`保留: ${totalKept} ✅  |  删除: ${totalRemoved} ❌  |  跳过频道: ${skippedChannels}`);
  console.error(`错分类率: ${(totalRemoved / totalChecked * 100).toFixed(1)}%`);

  if (removalLog.length > 0) {
    console.error(`\n被清理的频道 (${removalLog.length} 个):\n`);
    for (const r of removalLog) {
      console.error(`  #${r.channelId} [${r.keyword}] ${r.channelTitle}`);
      console.error(`    → 删除 ${r.removed} / 保留 ${r.kept}`);
      if (r.sampleRemoved.length > 0 && r.sampleRemoved[0].catPath) {
        console.log(JSON.stringify({ channel: r.channelTitle, keyword: r.keyword, sample: r.sampleRemoved }));
      }
    }
  }

  if (DRY_RUN) {
    console.error('\n以上为预览。加上 --fix 参数执行实际清理。');
  } else {
    console.error('\n✅ 清理完成。重启 Strapi 后生效。');
  }

  db.close();
}

main();
