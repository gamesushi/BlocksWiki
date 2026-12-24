#!/usr/bin/env node
/**
 * parse-fetnet.mjs — 把「遠傳 fetnet lifecircle」类文章网页拆解成 BlocksWiki 归一化 JSON。
 *
 * 该网站文章结构规整：<h1> 为大标题，每个小节以 <h2> 开头，正文是若干 <p>，
 * 每节通常配一张 <img>。本脚本无第三方依赖，纯正则解析。
 *
 * 输出 JSON 形如：
 * {
 *   "source":  { "url": "...", "title": "..." },
 *   "channel": { "title": "...", "description": "...", "visibility": "public" },
 *   "blocks":  [ { "heading": "...", "paragraphs": ["..."], "imageUrl": "https://...", "sourceUrl": "..." } ]
 * }
 *
 * 用法：
 *   node parse-fetnet.mjs <url|htmlFile> [-o out.json]
 * 例：
 *   node parse-fetnet.mjs https://www.fetnet.net/content/cbu/tw/lifecircle/travel/2025/04/OLIVE_YOUNG.html -o olive.json
 */

import { readFile, writeFile } from 'node:fs/promises';

// ---- 小工具 ---------------------------------------------------------------

function stripTags(html) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 广告 / 导流段落过滤：遠傳保代、friDay、心生活、漫遊、上網卡、eSIM、投保 等 */
function isPromo(text) {
  return /(遠傳保代|friDay|心生活|漫遊|上網卡|上网卡|eSIM|投保|回饋|遠傳幣|Klook|Agoda|Trip\.com|雄獅)/.test(
    text
  );
}

/** 图片出处 / 版权声明等纯说明Caption，非正文，跳过（如 japaholic 的「圖片來源」） */
function isCaption(text) {
  return /^(圖片來源|图片来源|photo\s*credit|出典|圖片出處|图片出处)/i.test(text.trim());
}

/** 目录 / 站点导航 / 空节等非正文小节标题 */
function isSkippableHeading(h) {
  return (
    !h ||
    /本文目錄|目录|延伸閱讀|延伸阅读|相關文章|相关文章|享受你的心發現|熱門文章|推薦閱讀|更多文章/.test(h)
  );
}

function absoluteUrl(src, origin) {
  if (!src) return '';
  if (/^https?:\/\//i.test(src)) return src;
  if (src.startsWith('//')) return 'https:' + src;
  if (src.startsWith('/')) return origin + src;
  return origin + '/' + src;
}

// ---- 解析主体 -------------------------------------------------------------

function parse(html, pageUrl) {
  const origin = (() => {
    try {
      return new URL(pageUrl).origin;
    } catch {
      return 'https://www.fetnet.net';
    }
  })();

  // 大标题
  const h1m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = h1m ? stripTags(h1m[1]) : '未命名文章';

  // 以 <h2> 为切分点：拿到 [heading, sectionHtml] 序列
  const h2re = /<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  const marks = [];
  let m;
  while ((m = h2re.exec(html)) !== null) {
    marks.push({ heading: stripTags(m[1]), start: m.index, contentStart: h2re.lastIndex });
  }

  const sections = [];
  const seenHeadings = new Set(); // 页面常把正文重复内嵌一次，按标题去重（首个出现为准）
  for (let i = 0; i < marks.length; i++) {
    const cur = marks[i];
    const end = i + 1 < marks.length ? marks[i + 1].start : html.length;
    const body = html.slice(cur.contentStart, end);
    if (isSkippableHeading(cur.heading)) continue;
    if (isPromo(cur.heading)) continue; // 整节导流/回饋广告（如「靠遠傳心生活拿最高15%回饋」）
    const key = cur.heading.replace(/\s+/g, '');
    if (seenHeadings.has(key)) continue;
    seenHeadings.add(key);

    // 段落：优先取 <p>，退化到裸文本
    let paragraphs = [];
    const pre = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let pm;
    while ((pm = pre.exec(body)) !== null) {
      const t = stripTags(pm[1]);
      if (t && !isPromo(t) && !isCaption(t)) paragraphs.push(t);
    }

    // 第一张图作为封面
    const imgm = body.match(/<img[^>]+src=["']([^"']+)["']/i);
    let imageUrl = imgm ? absoluteUrl(imgm[1], origin) : '';
    // 过滤作者头像 / footer logo 等非正文图
    if (/author|footer|logo|avatar/i.test(imageUrl)) imageUrl = '';

    // 整节都是广告导流（无有效正文）则跳过
    if (paragraphs.length === 0 && !imageUrl) continue;
    // 结尾导流小节（标题即含导流关键词）跳过
    if (isPromo(cur.heading) && paragraphs.length === 0) continue;

    sections.push({ heading: cur.heading, paragraphs, imageUrl, sourceUrl: pageUrl });
  }

  // 文章开头（</h1> 之后、第一个 <h2> 之前）的导语，作为首个 block
  if (marks.length > 0) {
    const introHtml = html.slice(h1m ? h1m.index + h1m[0].length : 0, marks[0].start);
    const introParas = [];
    const pre = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let pm;
    while ((pm = pre.exec(introHtml)) !== null) {
      const t = stripTags(pm[1]);
      if (t && !isPromo(t) && !isCaption(t) && t.length > 10) introParas.push(t);
    }
    const introImg = introHtml.match(/<img[^>]+src=["']([^"']+)["']/i);
    let introImage = introImg ? absoluteUrl(introImg[1], origin) : '';
    if (/author|footer|logo|avatar/i.test(introImage)) introImage = '';
    if (introParas.length > 0) {
      sections.unshift({
        heading: '簡介',
        paragraphs: introParas,
        imageUrl: introImage,
        sourceUrl: pageUrl,
      });
    }
  }

  const description = sections[0]?.paragraphs?.[0]?.slice(0, 480) || title;

  return {
    source: { url: pageUrl, title },
    channel: { title, description, visibility: 'public' },
    blocks: sections,
  };
}

// ---- CLI ------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('用法: node parse-fetnet.mjs <url|htmlFile> [-o out.json]');
    process.exit(1);
  }
  const input = args[0];
  const oIdx = args.indexOf('-o');
  const outFile = oIdx >= 0 ? args[oIdx + 1] : null;

  let html, pageUrl;
  if (/^https?:\/\//i.test(input)) {
    pageUrl = input;
    const res = await fetch(input, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
    });
    if (!res.ok) throw new Error(`抓取失败 HTTP ${res.status}`);
    html = await res.text();
  } else {
    html = await readFile(input, 'utf-8');
    pageUrl = args[1] && /^https?:\/\//i.test(args[1]) ? args[1] : 'https://www.fetnet.net';
  }

  const result = parse(html, pageUrl);
  const json = JSON.stringify(result, null, 2);
  if (outFile) {
    await writeFile(outFile, json, 'utf-8');
    console.error(
      `已解析：「${result.channel.title}」→ ${result.blocks.length} 个 block，写入 ${outFile}`
    );
  } else {
    console.log(json);
  }
}

main().catch((e) => {
  console.error('解析出错：', e.message);
  process.exit(1);
});
