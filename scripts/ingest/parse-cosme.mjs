#!/usr/bin/env node
/**
 * parse-cosme.mjs — 从 @cosme 台灣站（cosme.net.tw）抓取美妆单品，产出 BlocksWiki 归一化 JSON。
 *
 * 数据层级（已对照线上 HTML 核实 2026-07-17）：
 *   /tags           标签树（大 tag → 子 tag）
 *   /tags/{id}      某标签下的单品排行榜（编辑式 top 8，?page= 无效）
 *   /products?tag_id={id}  某标签的单品列表端点（一次最多 51 个，?page= 同样无效）→ 抓取主力
 *   /products/{pid} 单品详情：品牌/品线/系列/屬性路径/標籤/评分(JSON-LD)
 *   /reviews/{rid}  单篇心得：评分/正文/作者/日期
 *   /brands/{id}/products?page=N  品牌商品页（真正可翻页，完整目录用此法，后续扩展）
 *
 * 产出 JSON（与 ingest.mjs 兼容，且带 kind:"product" 让 ingest 走产品型分支）：
 * {
 *   "source":  { "url": "...", "title": "..." },
 *   "channel": { "title": "嬰兒洗髮 (cosme)", "description": "...", "visibility": "public" },
 *   "blocks":  [ { "kind":"product", "brand","line","name","series","categoryPath",
 *                  "categoryTagIds","tags","rating","reviewCount","bestRating","region",
 *                  "price":null, "imageUrl","sourceUrl","reviews":[...] } ]
 * }
 *
 * 注意：cosme 是「心得/排行榜」站，单品页【没有价格】。price 字段恒为 null，
 *       需另从 Olive Young / Rakuten / 品牌官网补充（见 README 说明）。
 *       cosme 评分满分是 7 星（bestRating=7），不是 5。
 *
 * 用法：
 *   # 单标签 → 一个 channel
 *   node parse-cosme.mjs --tag 1243 -o baby_shampoo.json
 *   # 大标签 + 其下所有子标签 → 每个子标签一个 channel，写入目录
 *   node parse-cosme.mjs --tag 1242 --recursive --out-dir ./cosme_1242
 *   # 含心得正文
 *   node parse-cosme.mjs --tag 1243 --include-reviews -o baby_shampoo.json
 *   # 列出全站大分类（先看清有哪些可抓）
 *   node parse-cosme.mjs --list-tags
 *   # 分批：抓某大分类（含其所有子 tag），每个子 tag 一个 channel
 *   node parse-cosme.mjs --all --big 1242 --out-dir ./cosme_baby
 *   # 全站：抓所有子 tag（默认），断点续传，可反复重跑
 *   node parse-cosme.mjs --all --out-dir ./cosme_all [--include-big-tags] [--limit-tags N] [--dry-run]
 *
 * 可选：--max-products N  --max-reviews N  --max-pages N  --delay-ms N  --base https://www.cosme.net.tw
 * 全量参数：--all  --big <id>  --include-big-tags  --limit-tags N  --out-dir <dir>  --dry-run
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ORIGIN = 'https://www.cosme.net.tw';
export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

// ---- 小工具 ---------------------------------------------------------------

export function stripTags(html) {
  let s = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  // cosme 的 meta 偶发「双重编码」(如 rom&amp;amp;nd)，单次替换会残留一层；
  // 循环到稳定为止，彻底解掉 N 重实体编码。
  const ENTITIES = [
    [/&nbsp;/g, ' '],
    [/&amp;/g, '&'],
    [/&quot;/g, '"'],
    [/&#39;/g, "'"],
    [/&#x27;/g, "'"],
    [/&lt;/g, '<'],
    [/&gt;/g, '>'],
  ];
  let prev;
  do {
    prev = s;
    for (const [re, rep] of ENTITIES) s = s.replace(re, rep);
  } while (s !== prev);
  return s.replace(/\s+/g, ' ').trim();
}

function abs(url, base = ORIGIN) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('//')) return 'https:' + url;
  if (url.startsWith('/')) return base + url;
  return base + '/' + url;
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function fetchText(url, { retry = 2 } = {}) {
  for (let i = 0; i <= retry; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (i === retry) throw new Error(`抓取失败 ${url}: ${e.message}`);
      await sleep(500 * (i + 1));
    }
  }
}

/** 从 <meta name="keywords" content="品牌,品名,系列"> 解析 brand/name/series（keywords 是干净的三段式） */
function parseMetaDesc(html) {
  const m = html.match(/<meta\s+name="keywords"\s+content="([^"]+)"/i);
  if (!m) return {};
  const parts = m[1].split(',').map((s) => stripTags(s));
  const out = {};
  if (parts[0]) out.brand = parts[0];
  if (parts[1]) out.name = parts[1];
  if (parts[2]) out.series = parts[2];
  return out;
}

// ---- 标签树 ---------------------------------------------------------------

/**
 * 解析根 /tags 的标签树。真实结构（已对照 2026-07-17 HTML 核实）：
 *   <li class="uc-tag-item">
 *     <div class="uc-tag-item-title"><a href="/tags/{BIG}">大标签名</a></div>
 *     <ol class="uc-tag-item-children">
 *       <li class="uc-tag-item-child"><a href="/tags/{CHILD}">子标签名</a></li>
 *       ...
 *     </ol>
 *   </li>
 * 返回 { bigTags:[{id,name,children:[{id,name}]}], allTags:[{id,name,parentId}] }
 */
async function fetchTagTree() {
  const html = await fetchText(`${ORIGIN}/tags`);
  const blockRe = /<li class="uc-tag-item">([\s\S]*?)<\/li>\s*(?=<li class="uc-tag-item">|$)/g;
  const bigTags = [];
  const allTags = [];
  let bm;
  while ((bm = blockRe.exec(html)) !== null) {
    const block = bm[1];
    const titleM = block.match(/uc-tag-item-title">\s*<a href="\/tags\/(\d+)"[^>]*>([^<]+)</);
    if (!titleM) continue;
    const bigId = titleM[1];
    const bigName = stripTags(titleM[2]);
    const children = [
      ...block.matchAll(/uc-tag-item-child">\s*<a href="\/tags\/(\d+)"[^>]*>([^<]+)</g),
    ].map((m) => ({ id: m[1], name: stripTags(m[2]) }));
    bigTags.push({ id: bigId, name: bigName, children });
    allTags.push({ id: bigId, name: bigName, parentId: null });
    for (const c of children) allTags.push({ id: c.id, name: c.name, parentId: bigId });
  }
  return { bigTags, allTags };
}

/** 地区启发式：cosme 不直接标地区，从 屬性/標籤/系列 文本命中关键词 */
const REGION_KW = [
  { region: '日系', re: /日系|日本|日貨|J-?Beauty/i },
  { region: '韓系', re: /韓系|韓國|韓妞|K-?Beauty/i },
  { region: '歐美', re: /歐美|歐系|歐洲/i },
  { region: '台系', re: /台灣|台系/i },
];
function inferRegion(texts = []) {
  const blob = texts.join(' ');
  for (const { region, re } of REGION_KW) if (re.test(blob)) return region;
  return null;
}

/** 取某个 tag 的名称（用于 channel 标题） */
async function fetchTagName(tagId) {
  const html = await fetchText(`${ORIGIN}/tags/${tagId}`);
  const m = html.match(/<meta property="og:title" content="([^"]+)"/i);
  if (m) return stripTags(m[1]);
  const t = html.match(/<title>([^<]+)<\/title>/i);
  return t ? stripTags(t[1]) : `tag ${tagId}`;
}

// ---- 单品列表 -------------------------------------------------------------

/**
 * 从某 tag 抽取单品链接（去重）。
 *
 * 重要：cosme 的 /tags/{id} 单品区是「编辑式 top 8」，服务端忽略 ?page=，
 * 翻页无效（已实测 page=2/3 与 page=1 完全相同）。真正能拿到该 tag 下较多
 * 单品的是 /products?tag_id={id} 列表端点——一次返回最多 51 个（硬上限，
 * 同样忽略 ?page=）。所以这里直接用 tag_id 端点，覆盖率从 8/标签 提到 ~51/标签
 * （对长尾 tag 已是完整数据；热门 tag 上限 51，更全量需走品牌页枚举，见 README）。
 * 返回单品 pid 数组（去重）。
 */
async function fetchProductIds(tagId) {
  const url = `${ORIGIN}/products?tag_id=${tagId}`;
  const html = await fetchText(url);
  const ids = [...new Set([...html.matchAll(/href="\/products\/(\d+)"/g)].map((m) => m[1]))];
  return ids;
}

// ---- 单品详情 -------------------------------------------------------------

function extractJsonLdRating(html) {
  // JSON-LD 里 ratingValue/reviewCount/bestRating 可能是字符串("4.7")也可能是数字(4.7)，两种都兼容
  const m = html.match(/"ratingValue"\s*:\s*"?([\d.]+)"?/);
  const c = html.match(/"reviewCount"\s*:\s*"?(\d+)"?/);
  const best = html.match(/"bestRating"\s*:\s*"?(\d+)"?/);
  if (!m) return {};
  return {
    rating: parseFloat(m[1]),
    reviewCount: c ? parseInt(c[1], 10) : null,
    bestRating: best ? parseInt(best[1], 10) : 7,
  };
}

function extractAttrRow(html, label) {
  // <div class="uc-product-detail"><div class="detail-label">屬性</div><div class="detail-text">...links...</div>
  const re = new RegExp(
    `<div class="detail-label">${label}</div><div class="detail-text">([\\s\\S]*?)</div>\\s*</div>`,
    'i'
  );
  const m = html.match(re);
  if (!m) return { texts: [], ids: [] };
  const texts = [...m[1].matchAll(/>([^<]+)<\/a>/g)].map((x) => stripTags(x[1]));
  const ids = [...m[1].matchAll(/href="\/tags\/(\d+)"/g)].map((x) => parseInt(x[1], 10));
  return { texts: texts.map((t) => t.trim()).filter(Boolean), ids };
}

const PLACEHOLDER = /product_default_|\/uploads\/images\/Rebranding|RebrandingFBSharing|facebook\.com\/tr|doubleclick\.net|google-analytics|googletagmanager|pixel|\.svg(\?|$)/i;

function isRealImage(u) {
  // 只接受真正图片文件；占位图、品牌 logo(svg)、追踪像素一律排除
  if (!/\.(jpg|jpeg|png|webp|gif)($|\?)/i.test(u)) return false;
  if (PLACEHOLDER.test(u)) return false;
  if (/brand_image|icons\/|black_star/i.test(u)) return false;
  return true;
}

function extractProductImage(html) {
  // 优先取产品主图：路径明确含 uploads/product_image/（cosme 真实单品图最可靠标记）。
  // 注意顺序：侧边栏「心得王」用户头像(user_image)常排在产品图之前，不能取第一张。
  const imgs = [...html.matchAll(/<img[^>]+(?:data-src|data-original|src)="([^"]+)"/gi)].map((m) => m[1]);
  for (const u of imgs) {
    if (/uploads\/product_image\//i.test(u)) return upsize(u);
  }
  // 兜底：其他真实图，但排除用户头像(user_image/user_icon)、品牌图、图标、占位、追踪像素
  const BLOCK = /user_image|user_icon|brand_image|icons\/|black_star|lazy_loading|vip\/|\.svg(\?|$)|product_default_|Rebranding|facebook\.com\/tr|pixel/i;
  for (const u of imgs) {
    if (!/\.(jpg|jpeg|png|webp|gif)($|\?)/i.test(u)) continue;
    if (BLOCK.test(u)) continue;
    if (/_120x120_|_160x160|_250x250_/.test(u) && !/product/i.test(u)) continue;
    return upsize(u);
  }
  return '';
}

/** 去掉 CDN 尺寸后缀拿原图：.../_150x150_xxx.jpeg → .../xxx.jpeg */
function upsize(u) {
  return u.replace(/_\d+x\d+_(?=[^/?]+\.(jpe?g|png|webp|gif)(\?|$))/i, '');
}

export function parseProduct(pid, html) {
  const meta = parseMetaDesc(html);
  const rating = extractJsonLdRating(html);
  const attr = extractAttrRow(html, '屬性'); // 分类路径
  const tagRow = extractAttrRow(html, '標籤'); // 标签
  const seriesRow = extractAttrRow(html, '系列'); // 系列

  // 行内品牌/品线：<div class="product-name"><a ...>BRAND LINE (共N款)</a></div>
  const lineM = html.match(/<div class="product-name"><a[^>]*>([\s\S]*?)<\/a>/i);
  const lineFull = lineM ? stripTags(lineM[1]).replace(/\s*\(共\d+款\)$/, '') : null;
  // 变体名：页面上第二个 product-name div（第一个是品线链接）
  const nameDivs = [...html.matchAll(/<div class="product-name">([\s\S]*?)<\/div>/gi)].map((m) =>
    stripTags(m[1])
  );
  const variantName = nameDivs[1] || nameDivs[0] || null;
  const name = meta.name || variantName;

  // 地区推断（cosme 本身不直接标地区；从 屬性路径 / 標籤 / 系列 文本启发式命中）
  const region = inferRegion([...attr.texts, ...tagRow.texts, ...(meta.series ? [meta.series] : [])]);

  return {
    kind: 'product',
    brand: meta.brand || (lineFull ? lineFull.split(' ')[0] : null),
    line: lineFull,
    name,
    series: meta.series || seriesRow.texts[0] || null,
    categoryPath: attr.texts,
    categoryTagIds: attr.ids,
    tags: tagRow.texts,
    rating: rating.rating ?? null,
    reviewCount: rating.reviewCount ?? null,
    bestRating: rating.bestRating ?? 7,
    region,
    price: null, // cosme 无价格，需外部补充
    imageUrl: extractProductImage(html),
    sourceUrl: `${ORIGIN}/products/${pid}`,
    sourceSite: 'cosme',
    reviews: [],
  };
}

// ---- 单篇心得 -------------------------------------------------------------

export function parseReview(rid, html) {
  const m = html.match(/"reviewRating"\s*:\s*\{[^}]*"ratingValue"\s*:\s*"([\d.]+)"/);
  const rating = m ? parseFloat(m[1]) : null;
  const dateM = html.match(/"datePublished"\s*:\s*"([^"]+)"/);
  const date = dateM ? dateM[1] : null;
  const authorM = html.match(/itemprop="author"[^>]*>\s*<[^>]*>([^<]+)</i) ||
    html.match(/class="[^"]*reviewer[^"]*"[^>]*>([^<]+)</i);
  const author = authorM ? stripTags(authorM[1]) : null;
  const bodyM = html.match(/itemprop="reviewBody"[^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/class="[^"]*review-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const text = bodyM ? stripTags(bodyM[1]) : '';
  return { rating, date, author, text, sourceUrl: `${ORIGIN}/reviews/${rid}` };
}

// ---- 主流程 ---------------------------------------------------------------

async function crawlTag(tagId, opts) {
  const name = await fetchTagName(tagId);
  const productIds = await fetchProductIds(tagId);
  console.error(`[tag ${tagId}] ${name} → ${productIds.length} 个单品`);

  const blocks = [];
  for (let i = 0; i < productIds.length && i < (opts.maxProducts || 1e9); i++) {
    const pid = productIds[i];
    try {
      const html = await fetchText(`${ORIGIN}/products/${pid}`);
      const block = parseProduct(pid, html);
      if (opts.includeReviews) {
        const revLinks = [
          ...html.matchAll(/href="(\/reviews\/\d+)"/g),
        ]
          .map((m) => m[1].split('/')[2])
          .filter((id) => id !== 'new');
        const revSeen = new Set();
        for (const rid of revLinks) {
          if (revSeen.has(rid)) continue;
          revSeen.add(rid);
          if (block.reviews.length >= (opts.maxReviews || 0)) break;
          try {
            const rh = await fetchText(`${ORIGIN}/reviews/${rid}`);
            block.reviews.push(parseReview(rid, rh));
            await sleep(opts.delayMs);
          } catch (e) {
            console.error(`    心得 ${rid} 失败: ${e.message}`);
          }
        }
      }
      blocks.push(block);
      console.error(
        `  [${i + 1}/${productIds.length}] ${[block.brand, block.name].filter(Boolean).join(' ')} ` +
          `(评分 ${block.rating ?? '-'}, ${block.reviews.length} 篇心得)`
      );
    } catch (e) {
      console.error(`  单品 ${pid} 失败: ${e.message}`);
    }
    await sleep(opts.delayMs);
  }

  return {
    source: { url: `${ORIGIN}/tags/${tagId}`, title: name },
    channel: {
      title: `${name} (cosme)`,
      description: `来自 @cosme 台湾站「${name}」标签下的单品库，共 ${blocks.length} 项。`,
      visibility: 'public',
    },
    blocks,
  };
}

async function main() {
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

  const opts = {
    maxProducts: opt['max-products'] ? parseInt(opt['max-products'], 10) : 1e9,
    maxReviews: opt['include-reviews'] ? (opt['max-reviews'] ? parseInt(opt['max-reviews'], 10) : 5) : 0,
    maxPages: opt['max-pages'] ? parseInt(opt['max-pages'], 10) : 5,
    delayMs: opt['delay-ms'] ? parseInt(opt['delay-ms'], 10) : 300,
    includeReviews: !!opt['include-reviews'],
  };

  // ---- 列出标签树（先看全站有哪些大分类，决定抓哪些） ----
  if (opt['list-tags']) {
    const { bigTags, allTags } = await fetchTagTree();
    console.log('BIG_ID\t大标签\t子标签数');
    for (const b of bigTags) console.log(`${b.id}\t${b.name}\t${b.children.length}`);
    console.error(`\n共 ${bigTags.length} 大 tag / ${allTags.length} 标签（含子 tag）。`);
    console.error('用法提示：');
    console.error('  node parse-cosme.mjs --all --big <BIG_ID> --out-dir ./cosme_<name>   # 分批抓某大分类');
    console.error('  node parse-cosme.mjs --all --out-dir ./cosme_all [--include-big-tags] # 抓全站所有子 tag');
    return;
  }

  // ---- 全量批量抓取 ----
  if (opt.all) {
    const { bigTags, allTags } = await fetchTagTree();
    /** @type {{id:string,name:string,parentId:?string}[]} */
    let targets = [];
    if (opt.big) {
      const big = bigTags.find((b) => String(b.id) === String(opt.big));
      if (!big) {
        console.error(`找不到大 tag ${opt.big}（用 --list-tags 查看）`);
        process.exit(1);
      }
      targets = [
        { id: big.id, name: big.name, parentId: null },
        ...big.children.map((c) => ({ id: c.id, name: c.name, parentId: big.id })),
      ];
      console.error(`分批模式：大 tag「${big.name}」(${big.id}) 共 ${targets.length} 个标签`);
    } else {
      const bigById = new Map(bigTags.map((b) => [b.id, b]));
      // 默认：所有子 tag（叶子，通常挂产品）+ 无子的大 tag（自身可能直接挂产品）。
      // 有子的大 tag 是纯目录，跳过（其产品已被子 tag 覆盖）。--include-big-tags 则全抓。
      targets = allTags.filter((t) => {
        if (t.parentId !== null) return true;
        const big = bigById.get(t.id);
        return opt['include-big-tags'] ? true : big ? big.children.length === 0 : true;
      });
      console.error(
        `全站模式：共 ${targets.length} 个标签（默认=子 tag + 无子大 tag${opt['include-big-tags'] ? '；含全部大 tag' : ''}）`
      );
    }
    if (opt['limit-tags']) targets = targets.slice(0, parseInt(opt['limit-tags'], 10));

    const dir = opt['out-dir'] || './cosme_all';
    await mkdir(dir, { recursive: true });

    if (opt['dry-run']) {
      console.error(`[dry-run] 将抓取 ${targets.length} 个标签 → ${dir}/（不实际抓取）。去掉 --dry-run 执行。`);
      for (const t of targets.slice(0, 25)) console.log(`${t.id}\t${t.name}\tparent=${t.parentId ?? ''}`);
      if (targets.length > 25) console.error(`... 其余 ${targets.length - 25} 个省略`);
      return;
    }

    const manifest = [];
    let done = 0;
    let skipped = 0;
    for (const t of targets) {
      const file = `${dir}/${t.id}.json`;
      // 断点续传：已存在且非空则跳过（可反复重跑、中断恢复、分批叠加）
      if (existsSync(file)) {
        try {
          const prev = JSON.parse(await readFile(file, 'utf-8'));
          if (prev.blocks && prev.blocks.length > 0) {
            console.error(`跳过(已抓) ${t.id} ${t.name}`);
            skipped++;
            continue;
          }
        } catch {
          /* 损坏则重抓 */
        }
      }
      const data = await crawlTag(t.id, opts);
      if (data.blocks.length === 0) {
        console.error(`空(无产品) ${t.id} ${t.name}`);
        skipped++;
        continue;
      }
      await writeFile(file, JSON.stringify(data, null, 2), 'utf-8');
      const revN = data.blocks.reduce((s, b) => s + (b.reviews?.length || 0), 0);
      manifest.push({ tagId: t.id, name: t.name, parentId: t.parentId, file, products: data.blocks.length, reviews: revN });
      done++;
      console.error(`[${done}] 写出 ${file} (${data.blocks.length} 产品, ${revN} 心得)`);
    }
    await writeFile(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2), 'utf-8');
    console.error(`\n完成：${done} 个 channel 写入 ${dir}/，跳过 ${skipped} 个。manifest.json 已生成。`);
    return;
  }

  // ---- 单标签 / 递归（原有） ----
  if (!opt.tag) {
    console.error(
      '用法:\n' +
        '  node parse-cosme.mjs --tag <id> [-o out.json | --out-dir dir] [--recursive] [--include-reviews]\n' +
        '  node parse-cosme.mjs --list-tags\n' +
        '  node parse-cosme.mjs --all [--big <id>] [--include-big-tags] [--limit-tags N] [--out-dir dir] [--dry-run] [--include-reviews] [--delay-ms N]'
    );
    process.exit(1);
  }
  const tagId = String(opt.tag);

  // 递归模式：抓某大 tag 的直接子标签，逐个生成 channel
  if (opt.recursive) {
    const { bigTags } = await fetchTagTree();
    const big = bigTags.find((b) => String(b.id) === String(tagId));
    const targets = big ? big.children.map((c) => ({ id: c.id, name: c.name })) : [{ id: tagId, name: null }];
    if (!opt['out-dir']) {
      console.error('递归模式需要 --out-dir <dir>');
      process.exit(1);
    }
    const dir = String(opt['out-dir']);
    await mkdir(dir, { recursive: true });
    const manifest = [];
    for (const t of targets) {
      const data = await crawlTag(t.id, opts);
      const file = `${dir}/${t.id}.json`;
      await writeFile(file, JSON.stringify(data, null, 2), 'utf-8');
      manifest.push({ tagId: t.id, file, channel: data.channel.title, products: data.blocks.length });
      console.error(`已写出 ${file}`);
    }
    await writeFile(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2), 'utf-8');
    console.error(`\n完成：${manifest.length} 个 channel，写入 ${dir}/（含 manifest.json）`);
    return;
  }

  const data = await crawlTag(tagId, opts);
  if (opt.o || opt.out) {
    const file = opt.o || opt.out;
    await writeFile(file, JSON.stringify(data, null, 2), 'utf-8');
    console.error(`已写出 ${file}（${data.blocks.length} 个产品型 block）`);
  } else {
    console.log(JSON.stringify(data, null, 2));
  }
}

// 仅当作为脚本直接运行时执行 main()；被 import 时（如 crawl-cosme-pool.mjs 复用解析函数）不执行。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('cosme 抓取出错：', e.message);
    process.exit(1);
  });
}
