#!/usr/bin/env node
/**
 * crawl-cosme-pool.mjs — cosme.net.tw 全量「产品池」抓取器。
 *
 * 背景：新架构下「1 产品 = 1 block」，产品来自哪个 tag 页不再重要——只需要把
 *   全站唯一产品抓成一个扁平产品池（pool.jsonl），之后再按产品自身的
 *   categoryPath + tags 重新切频道（build-channels 步骤）。
 *
 * 关键发现（2026-07-17 核实）：cosme 有 sitemap 索引
 *   https://www.cosme.net.tw/sitemap.xml → sitemap1..46.xml.gz
 *   其中直接列出全部 ~121,518 个唯一 /products/{id} URL（ID 1–127712）。
 *   → 用 sitemap 收割 ID 比盲目 1..N 枚举精确得多（0 浪费在空 ID 上）。
 *
 * 两步用法：
 *   # 1) 收割全站产品 ID（写 <out>/product-ids.txt，约 12 万行）
 *   node crawl-cosme-pool.mjs --harvest --out-dir ~/data/cosme_pool
 *
 *   # 2) 抓取产品池（并发 + 断点续传，可随时 Ctrl-C 再重跑）
 *   node crawl-cosme-pool.mjs --crawl --out-dir ~/data/cosme_pool --concurrency 4 --delay-ms 250
 *
 *   # 小样测试：只抓前 50 个
 *   node crawl-cosme-pool.mjs --crawl --out-dir ~/data/cosme_pool --limit 50
 *
 * 输出：
 *   <out>/product-ids.txt   全站产品 ID（每行一个，升序）
 *   <out>/pool.jsonl        产品池，每行一个产品 JSON（parseProduct 产物 + kind:"product"）
 *   <out>/failed.txt        抓取失败/404 的 ID（每行 "id\t原因"）
 *
 * 断点续传：启动时读取 pool.jsonl 里已抓的 id + failed.txt 里已知失败的 id，跳过。
 *
 * 可选：--include-reviews [--max-reviews N]  --limit N  --ids <file>  --base <url>
 *   --concurrency N（默认 4）  --delay-ms N（每个 worker 每次请求后的间隔，默认 250）
 */

import { readFile, writeFile, mkdir, appendFile, open } from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { ORIGIN, UA, fetchText, parseProduct, parseReview, sleep } from './parse-cosme.mjs';

// ---- args ----------------------------------------------------------------
function parseArgs() {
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

// ---- sitemap 收割 --------------------------------------------------------
async function fetchGz(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // 有的返回未压缩、有的 gzip；用 zlib 尝试解压，失败则按原文
  const { gunzipSync } = await import('node:zlib');
  try {
    return gunzipSync(buf).toString('utf-8');
  } catch {
    return buf.toString('utf-8');
  }
}

async function harvest(outDir) {
  await mkdir(outDir, { recursive: true });
  console.error('下载 sitemap 索引…');
  const index = await fetchGz(`${ORIGIN}/sitemap.xml`);
  const subs = [...new Set([...index.matchAll(/<loc>([^<]+sitemap\d+\.xml\.gz)<\/loc>/g)].map((m) => m[1]))];
  console.error(`索引含 ${subs.length} 个子 sitemap，逐个扫描产品 URL…`);
  const ids = new Set();
  let n = 0;
  for (const sub of subs) {
    n++;
    try {
      const xml = await fetchGz(sub);
      const found = [...xml.matchAll(/products\/(\d+)/g)].map((m) => m[1]);
      for (const id of found) ids.add(id);
      if (found.length) console.error(`  [${n}/${subs.length}] ${sub.split('/').pop()}: +${new Set(found).size} 产品（累计 ${ids.size}）`);
    } catch (e) {
      console.error(`  [${n}/${subs.length}] ${sub} 失败: ${e.message}`);
    }
  }
  const sorted = [...ids].map(Number).sort((a, b) => a - b);
  const file = `${outDir}/product-ids.txt`;
  await writeFile(file, sorted.join('\n') + '\n', 'utf-8');
  console.error(`\n收割完成：${sorted.length} 个唯一产品 ID（${sorted[0]}–${sorted[sorted.length - 1]}）→ ${file}`);
  return file;
}

// ---- 读取已完成 id（断点续传）--------------------------------------------
async function readDoneIds(poolFile, failedFile) {
  const done = new Set();
  for (const [file, field] of [[poolFile, 'pool'], [failedFile, 'failed']]) {
    if (!existsSync(file)) continue;
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      if (field === 'pool') {
        const m = line.match(/"sourceUrl":"[^"]*\/products\/(\d+)"/);
        if (m) done.add(m[1]);
      } else {
        const id = line.split(/\s|\t/)[0];
        if (id) done.add(id);
      }
    }
  }
  return done;
}

// ---- 串行写入队列（避免并发 append 交错）--------------------------------
function makeWriter(file) {
  let chain = Promise.resolve();
  return (line) => {
    chain = chain.then(() => appendFile(file, line));
    return chain;
  };
}

// ---- 抓单个产品 ----------------------------------------------------------
async function crawlOne(pid, opts) {
  let html;
  try {
    html = await fetchText(`${ORIGIN}/products/${pid}`, { retry: 2 });
  } catch (e) {
    return { ok: false, reason: e.message.includes('404') ? '404' : e.message };
  }
  const block = parseProduct(pid, html);
  // 至少要有品名或品牌，否则视为无效页
  if (!block.name && !block.brand) return { ok: false, reason: 'no-name' };
  if (opts.includeReviews) {
    const revLinks = [...new Set([...html.matchAll(/href="\/reviews\/(\d+)"/g)].map((m) => m[1]))];
    for (const rid of revLinks) {
      if (block.reviews.length >= opts.maxReviews) break;
      try {
        const rh = await fetchText(`${ORIGIN}/reviews/${rid}`, { retry: 1 });
        block.reviews.push(parseReview(rid, rh));
      } catch { /* 跳过失败心得 */ }
      await sleep(opts.delayMs);
    }
  }
  return { ok: true, block };
}

// ---- 并发抓取 ------------------------------------------------------------
async function crawl(outDir, opts) {
  await mkdir(outDir, { recursive: true });
  const idsFile = opts.ids || `${outDir}/product-ids.txt`;
  if (!existsSync(idsFile)) {
    console.error(`找不到 ID 列表 ${idsFile}。先跑 --harvest。`);
    process.exit(1);
  }
  const allIds = (await readFile(idsFile, 'utf-8')).split('\n').map((s) => s.trim()).filter(Boolean);
  const poolFile = `${outDir}/pool.jsonl`;
  const failedFile = `${outDir}/failed.txt`;
  const done = await readDoneIds(poolFile, failedFile);
  let todo = allIds.filter((id) => !done.has(id));
  if (opts.limit) todo = todo.slice(0, opts.limit);
  console.error(`总 ID ${allIds.length}，已完成 ${done.size}，本次待抓 ${todo.length}（并发 ${opts.concurrency}，间隔 ${opts.delayMs}ms）`);

  const writePool = makeWriter(poolFile);
  const writeFailed = makeWriter(failedFile);
  let idx = 0, okCount = 0, failCount = 0;
  const t0 = Date.now();

  async function worker(wid) {
    while (idx < todo.length) {
      const pid = todo[idx++];
      const my = idx;
      const r = await crawlOne(pid, opts);
      if (r.ok) {
        await writePool(JSON.stringify(r.block) + '\n');
        okCount++;
        if (okCount % 200 === 0) {
          const rate = okCount / ((Date.now() - t0) / 1000);
          const eta = ((todo.length - my) / rate / 60).toFixed(0);
          console.error(`  [${my}/${todo.length}] ok=${okCount} fail=${failCount} · ${rate.toFixed(1)}/s · ETA ~${eta}min · 最近: ${[r.block.brand, r.block.name].filter(Boolean).join(' ').slice(0, 40)}`);
        }
      } else {
        await writeFailed(`${pid}\t${r.reason}\n`);
        failCount++;
      }
      await sleep(opts.delayMs);
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, (_, i) => worker(i)));
  console.error(`\n完成：新增 ${okCount} 产品，失败/跳过 ${failCount}。池文件累计 → ${poolFile}`);
  console.error(`耗时 ${((Date.now() - t0) / 60000).toFixed(1)} 分钟。可反复重跑本命令续抓。`);
}

// ---- main ----------------------------------------------------------------
async function main() {
  const opt = parseArgs();
  const outDir = opt['out-dir'] || './cosme_pool';
  const opts = {
    ids: opt.ids || null,
    concurrency: opt.concurrency ? parseInt(opt.concurrency, 10) : 4,
    delayMs: opt['delay-ms'] ? parseInt(opt['delay-ms'], 10) : 250,
    includeReviews: !!opt['include-reviews'],
    maxReviews: opt['max-reviews'] ? parseInt(opt['max-reviews'], 10) : 5,
    limit: opt.limit ? parseInt(opt.limit, 10) : 0,
  };

  if (opt.harvest) {
    await harvest(outDir);
    if (!opt.crawl) return;
  }
  if (opt.crawl || (!opt.harvest)) {
    await crawl(outDir, opts);
  }
}

main().catch((e) => {
  console.error('产品池抓取出错：', e.message);
  process.exit(1);
});
