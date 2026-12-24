#!/usr/bin/env node
/**
 * ingest.mjs — 把归一化 JSON（parse-fetnet.mjs 的产物）以某个用户名义录入 BlocksWiki。
 *
 * 全程走真实 HTTP API（与前端同一条链路），因此 creator/owner/connectorName、
 * pairKey、计数器、通知等都由后端 controller/lifecycle 正确生成，绝不写脏数据。
 *
 * 流程：
 *   1. 确保「虚假用户」存在：先 register，失败（用户名/邮箱已存在）则 login 拿 JWT。
 *   2. 找/建 Channel（同名 + 同属主则复用，避免重复导入）。
 *   3. 逐条创建 Block（Editor.js content：header + image + paragraphs）。
 *   4. 每个 Block connect 到该 Channel（connect 幂等，pairKey 唯一）。
 *
 * 用法：
 *   node ingest.mjs --data olive.json \
 *     [--base http://localhost:1338] \
 *     [--username mei_seoulhaul] [--password ****] [--email x@example.com] \
 *     [--visibility public|closed|private] [--force]
 *
 * --force：即使 Channel 已存在也继续追加 Block（默认已存在则跳过导入）。
 *
 * --dedup：配合 --data-dir，按 sourceUrl 全局去重——同一单品只建一个 block，
 *   并 connect 到所有包含它的频道（下游频道共享同一产品）。重跑幂等（按 sourceUrl 复用已建 block）。
 *   加 --dry-run 只输出去重计划、不请求 Strapi。
 */

import { readFile, readdir } from 'node:fs/promises';

/**
 * 品牌 → 产地对照表（scripts/data/brand-regions.json）。导入时优先用它定地区：
 * 关键词推断会把带"日系彩妆"标签的韩国品牌标成日系。表里没有的品牌才退回推断值。
 */
const BRAND_REGION = await (async () => {
  try {
    const raw = JSON.parse(await readFile(new URL('../data/brand-regions.json', import.meta.url), 'utf8'));
    const map = new Map();
    for (const [region, brands] of Object.entries(raw)) {
      if (region.startsWith('_')) continue;
      for (const b of brands) map.set(b.trim().toLowerCase(), region);
    }
    return map;
  } catch {
    return new Map();
  }
})();
const regionForBrand = (brand) => (brand ? BRAND_REGION.get(String(brand).trim().toLowerCase()) : undefined);

// ---- 参数 -----------------------------------------------------------------

function getArgs() {
  const a = process.argv.slice(2);
  const opt = {};
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k.startsWith('--')) {
      const key = k.slice(2);
      const val = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
      opt[key] = val;
    }
  }
  return opt;
}

// 一个默认的「虚假用户」人设：韓系美妝掃貨分享者。可用 --username 等覆盖。
const DEFAULT_PERSONA = {
  username: 'mei_seoulhaul',
  email: 'mei.seoulhaul@example.com',
  password: 'Blockswiki#Fake2026',
};

// ---- HTTP 小工具 ----------------------------------------------------------

let BASE = 'http://localhost:1338';

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json };
}

// ---- 步骤 -----------------------------------------------------------------

async function ensureUser(persona) {
  // 先尝试注册
  const reg = await api('/api/auth/local/register', {
    method: 'POST',
    body: { username: persona.username, email: persona.email, password: persona.password },
  });
  if (reg.ok && reg.json?.jwt) {
    console.error(`已创建虚假用户：${persona.username}（${persona.email}）`);
    return { jwt: reg.json.jwt, user: reg.json.user, created: true };
  }
  // 已存在 → 登录
  const login = await api('/api/auth/local', {
    method: 'POST',
    body: { identifier: persona.username, password: persona.password },
  });
  if (login.ok && login.json?.jwt) {
    console.error(`虚假用户已存在，直接登录：${persona.username}`);
    return { jwt: login.json.jwt, user: login.json.user, created: false };
  }
  throw new Error(
    `无法确保用户存在：register=${reg.status} ${JSON.stringify(reg.json?.error?.message ?? reg.json)}; ` +
      `login=${login.status} ${JSON.stringify(login.json?.error?.message ?? login.json)}`
  );
}

async function findOrCreateChannel(token, username, channel) {
  // 同名 + 同属主 → 复用
  const q =
    `/api/channels?filters[title][$eq]=${encodeURIComponent(channel.title)}` +
    `&filters[ownerName][$eq]=${encodeURIComponent(username)}&pagination[pageSize]=1`;
  const found = await api(q, { token });
  const hit = found.json?.data?.[0];
  if (hit) {
    return { channel: hit, created: false };
  }
  const res = await api('/api/channels', {
    method: 'POST',
    token,
    body: {
      data: {
        title: channel.title,
        description: channel.description ?? '',
        visibility: channel.visibility ?? 'public',
      },
    },
  });
  if (!res.ok) throw new Error(`创建 Channel 失败 ${res.status}: ${JSON.stringify(res.json)}`);
  return { channel: res.json.data, created: true };
}

/** 归一化 block → Editor.js OutputData */
function toEditorJs(b) {
  const blocks = [];
  if (b.heading) blocks.push({ type: 'header', data: { text: b.heading, level: 2 } });
  if (b.imageUrl) {
    blocks.push({
      type: 'image',
      data: {
        file: { url: b.imageUrl },
        url: b.imageUrl,
        caption: b.heading ?? '',
        withBorder: false,
        withBackground: false,
        stretched: false,
      },
    });
  }
  for (const p of b.paragraphs ?? []) {
    if (p && p.trim()) blocks.push({ type: 'paragraph', data: { text: p } });
  }
  return { time: Date.now(), blocks, version: '2.30.7' };
}

/**
 * 产品型 block（kind: "product"）→ Editor.js 正文 + productAttrs。
 * 正文给出可读摘要（品牌/系列/分类/标签/评分），结构化字段全部进 productAttrs。
 */
function toProductEditorJs(p) {
  const blocks = [];
  const title = [p.brand, p.name].filter(Boolean).join(' ');
  blocks.push({ type: 'header', data: { text: title || p.line || '未命名单品', level: 2 } });
  if (p.imageUrl) {
    blocks.push({
      type: 'image',
      data: {
        file: { url: p.imageUrl },
        url: p.imageUrl,
        caption: title,
        withBorder: false,
        withBackground: false,
        stretched: false,
      },
    });
  }
  const lines = [];
  if (p.line) lines.push(`系列/品线：${p.line}`);
  if (p.series) lines.push(`系列：${p.series}`);
  if (Array.isArray(p.categoryPath) && p.categoryPath.length) lines.push(`分类：${p.categoryPath.join(' > ')}`);
  if (typeof p.rating === 'number') {
    const scale = p.bestRating && p.bestRating !== 5 ? `（满分 ${p.bestRating}）` : '';
    lines.push(`评分：${p.rating}${scale}（${p.reviewCount ?? '?'} 篇心得）`);
  }
  if (Array.isArray(p.tags) && p.tags.length) lines.push(`标签：${p.tags.join('、')}`);
  if (p.region) lines.push(`地区：${p.region}`);
  if (typeof p.price === 'number' || (typeof p.price === 'string' && p.price)) lines.push(`参考价：${p.price}`);
  for (const l of lines) blocks.push({ type: 'paragraph', data: { text: l } });
  // 前 1~2 条心得作为正文预览（完整数据存 productAttrs.reviews）
  const previews = Array.isArray(p.reviews) ? p.reviews.slice(0, 2) : [];
  for (const r of previews) {
    const head = typeof r.rating === 'number' ? `【${r.rating}星】` : '';
    const body = (r.text || '').slice(0, 200);
    if (body) blocks.push({ type: 'paragraph', data: { text: head + body } });
  }
  return { time: Date.now(), blocks, version: '2.30.7' };
}

async function createBlock(token, b) {
  // 产品型 block
  if (b.kind === 'product') {
    const content = toProductEditorJs(b);
    if (content.blocks.length === 0) return null;
    const productAttrs = {
      brand: b.brand ?? null,
      line: b.line ?? null,
      name: b.name ?? null,
      series: b.series ?? null,
      categoryPath: Array.isArray(b.categoryPath) ? b.categoryPath : [],
      categoryTagIds: Array.isArray(b.categoryTagIds) ? b.categoryTagIds : [],
      tags: Array.isArray(b.tags) ? b.tags : [],
      rating: typeof b.rating === 'number' ? b.rating : null,
      reviewCount: typeof b.reviewCount === 'number' ? b.reviewCount : null,
      bestRating: typeof b.bestRating === 'number' ? b.bestRating : 7,
      region: regionForBrand(b.brand) ?? b.region ?? null,
      price: b.price ?? null,
      sourceSite: b.sourceSite ?? 'cosme',
      productUrl: b.sourceUrl ?? null,
      reviews: Array.isArray(b.reviews) ? b.reviews : [],
    };
    const res = await api('/api/blocks', {
      method: 'POST',
      token,
      body: { data: { content, blockType: 'text', sourceUrl: b.sourceUrl, productAttrs } },
    });
    if (!res.ok) throw new Error(`创建产品 Block 失败 ${res.status}: ${JSON.stringify(res.json)}`);
    return res.json.data;
  }
  // 文章型 block（原逻辑）
  const content = toEditorJs(b);
  if (content.blocks.length === 0) return null;
  const blockType = (b.paragraphs?.length ?? 0) > 0 ? 'text' : b.imageUrl ? 'image' : 'text';
  const res = await api('/api/blocks', {
    method: 'POST',
    token,
    body: { data: { content, blockType, sourceUrl: b.sourceUrl } },
  });
  if (!res.ok) throw new Error(`创建 Block 失败 ${res.status}: ${JSON.stringify(res.json)}`);
  return res.json.data;
}

async function connect(token, blockId, channelId) {
  const res = await api('/api/connections/connect', {
    method: 'POST',
    token,
    body: { blockId, channelId },
  });
  if (!res.ok) throw new Error(`connect 失败 ${res.status}: ${JSON.stringify(res.json)}`);
  return { data: res.json.data, duplicated: !!res.json.meta?.duplicated };
}

/**
 * 按 sourceUrl 查找已存在的 block；存在则复用（幂等，便于重跑/断点），
 * 否则创建。这样 --dedup 模式跨文件、跨次运行都不会产生重复 block。
 */
async function findOrCreateBlockBySource(token, b) {
  if (b.sourceUrl) {
    const q = `/api/blocks?filters[sourceUrl][$eq]=${encodeURIComponent(b.sourceUrl)}&pagination[pageSize]=1`;
    const found = await api(q, { token });
    const hit = found.json?.data?.[0];
    if (hit) return { id: hit.documentId, created: false };
  }
  const block = await createBlock(token, b);
  if (!block) return { id: null, created: false };
  return { id: block.documentId, created: true };
}

/**
 * --dedup 模式：加载 data-dir 下所有 channel JSON，按 sourceUrl 全局去重。
 * 同一单品只建一个 block，再 connect 到所有包含它的频道（下游频道引用同一产品）。
 * 支持 --dry-run：只输出去重计划，不请求 Strapi。
 */
async function ingestDedup(persona, jwt, dir, opt) {
  const base = dir.replace(/\/$/, '');
  const files = (await readdir(base))
    .filter((f) => f.endsWith('.json') && f !== 'manifest.json')
    .sort();
  if (files.length === 0) {
    console.error(`目录 ${dir} 下没有可录入的 *.json`);
    process.exit(1);
  }

  // 载入并建立「单品 → 所属频道文件」映射
  const channels = [];
  const bySource = new Map();
  for (const f of files) {
    const data = JSON.parse(await readFile(`${base}/${f}`, 'utf-8'));
    const spec = { ...data.channel };
    if (opt.visibility) spec.visibility = opt.visibility;
    const blocks = data.blocks ?? [];
    channels.push({ file: f, spec, blocks });
    for (const b of blocks) {
      const key = b.sourceUrl || (b.kind === 'product' ? [b.brand, b.name].join('|') : b.heading);
      if (!key) continue;
      if (!bySource.has(key)) bySource.set(key, { block: b, files: new Set() });
      bySource.get(key).files.add(f);
    }
  }

  const totalRefs = channels.reduce((s, c) => s + c.blocks.length, 0);
  const unique = bySource.size;
  const dup = totalRefs - unique;
  console.error(
    `去重计划：频道文件=${files.length}, 引用总次数=${totalRefs}, 唯一单品=${unique}, 跨频道重复=${dup}`
  );

  if (opt['dry-run']) {
    console.error('[dry-run] 不实际请求 Strapi。去掉 --dry-run 执行。');
    console.error(`将创建：${files.length} 个频道, ${unique} 个唯一 block, ~${totalRefs} 条连接`);
    return { channels: files.length, totalRefs, unique, dup };
  }

  // 1) 建/复用频道
  const channelIdByFile = {};
  for (const c of channels) {
    const { channel, created } = await findOrCreateChannel(jwt, persona.username, c.spec);
    channelIdByFile[c.file] = channel.documentId;
    console.error(`Channel ${created ? '新建' : '复用'}「${c.spec.title}」 ${channel.documentId}`);
  }

  // 2) 建/查 block + 连接所有所属频道
  let createdBlocks = 0;
  let reusedBlocks = 0;
  let connected = 0;
  for (const [, entry] of bySource) {
    const { id, created } = await findOrCreateBlockBySource(jwt, entry.block);
    if (!id) continue;
    if (created) createdBlocks++;
    else reusedBlocks++;
    for (const f of entry.files) {
      const { duplicated } = await connect(jwt, id, channelIdByFile[f]);
      if (!duplicated) connected++;
    }
  }
  console.error(
    `\n=== 去重录入完成：channels=${files.length} uniqueBlocks=${unique} (新建${createdBlocks}/复用${reusedBlocks}) connections=${connected} ===`
  );
  return { channels: files.length, unique, createdBlocks, reusedBlocks, connected };
}

// ---- 主流程 ---------------------------------------------------------------

async function ingestOne(persona, jwt, file, opt) {
  const data = JSON.parse(await readFile(file, 'utf-8'));
  const channelSpec = { ...data.channel };
  if (opt.visibility) channelSpec.visibility = opt.visibility;

  const { channel, created: chCreated } = await findOrCreateChannel(jwt, persona.username, channelSpec);
  console.error(
    `Channel ${chCreated ? '已创建' : '已存在(复用)'}：「${channel.title}」 documentId=${channel.documentId} slug=${channel.slug}`
  );

  if (!chCreated && !opt.force) {
    console.error('  Channel 已存在，跳过 Block 导入（如需追加请加 --force）。');
    return { file, channel, created: 0, connected: 0, skipped: true };
  }

  let createdCount = 0;
  let connectedCount = 0;
  const blocks = data.blocks ?? [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const block = await createBlock(jwt, b);
    if (!block) continue;
    createdCount++;
    const { duplicated } = await connect(jwt, block.documentId, channel.documentId);
    if (!duplicated) connectedCount++;
    const label = b.kind === 'product' ? [b.brand, b.name].filter(Boolean).join(' ') : b.heading;
    console.error(`  [${i + 1}/${blocks.length}] ${String(label ?? '').slice(0, 40)} → block=${block.documentId}`);
  }
  return { file, channel, created: createdCount, connected: connectedCount, skipped: false };
}

async function main() {
  const opt = getArgs();
  if (!opt.data && !opt['data-dir']) {
    console.error(
      '用法: node ingest.mjs --data <normalized.json> [--base URL] [--username ..] [--force]\n' +
        '      node ingest.mjs --data-dir <dir>  (批量录入目录下每个 *.json 为一个 Channel)'
    );
    process.exit(1);
  }
  if (opt.base) BASE = String(opt.base).replace(/\/$/, '');

  const persona = {
    username: opt.username || DEFAULT_PERSONA.username,
    email: opt.email || DEFAULT_PERSONA.email,
    password: opt.password || DEFAULT_PERSONA.password,
  };

  console.error(`目标后端：${BASE}`);
  const { jwt } = await ensureUser(persona);

  if (opt['data-dir']) {
    const dir = String(opt['data-dir']);
    if (opt.dedup) {
      await ingestDedup(persona, jwt, dir, opt);
      return;
    }
    const files = (await readdir(dir))
      .filter((f) => f.endsWith('.json') && f !== 'manifest.json')
      .map((f) => `${dir.replace(/\/$/, '')}/${f}`)
      .sort();
    if (files.length === 0) {
      console.error(`目录 ${dir} 下没有可录入的 *.json`);
      process.exit(1);
    }
    console.error(`批量录入：${files.length} 个文件`);
    const results = [];
    for (const f of files) {
      console.error(`\n--- ${f} ---`);
      results.push(await ingestOne(persona, jwt, f, opt));
    }
    const totalBlocks = results.reduce((s, r) => s + r.created, 0);
    const totalConn = results.reduce((s, r) => s + r.connected, 0);
    console.error(`\n=== 批量录入完成：channels=${results.length} blocks=${totalBlocks} connections=${totalConn} ===`);
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  const result = await ingestOne(persona, jwt, opt.data, opt);
  printSummary(
    persona,
    result.channel,
    result.created,
    result.connected
  );
}

function printSummary(persona, channel, blocks, connections) {
  console.error('\n=== 录入完成 ===');
  const out = {
    user: persona.username,
    email: persona.email,
    password: persona.password,
    channelTitle: channel.title,
    channelSlug: channel.slug,
    channelId: channel.documentId,
    blocksCreated: blocks,
    connectionsCreated: connections,
    frontendPath: `/channel/${channel.slug}`,
  };
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error('录入出错：', e.message);
  process.exit(1);
});
