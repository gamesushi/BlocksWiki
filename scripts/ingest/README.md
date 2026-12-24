# 网页 → BlocksWiki 内容录入工具

把外部文章网页拆解成 Block，并以某个用户名义录入 BlocksWiki（channel + blocks + connections）。
两段式设计，可复用：

```
网页 URL ──parse-fetnet.mjs──▶ 归一化 JSON ──ingest.mjs──▶ BlocksWiki(HTTP API)
```

全程走真实 HTTP API（与前端同链路），因此 creator/owner/connectorName、pairKey、
计数器、通知等都由后端 controller/lifecycle 生成，**不会写脏数据**。

## 依赖

无第三方依赖，纯 Node（≥ 20，与 `api/` 相同的运行时，推荐 arm64 node v24）。

## 1) 解析网页

```bash
node parse-fetnet.mjs <url|htmlFile> [pageUrlWhenLocal] -o out.json
```

- 输入可以是 URL（自动抓取）或本地 HTML 文件。
- 适配「遠傳 fetnet lifecircle」文章结构：`<h1>` 标题 + 每节 `<h2>` + `<p>` 正文 + 每节配图。
- 自动去重（页面常重复内嵌正文一次）、剔除目录/站点导航/广告导流小节。
- 产物 JSON：
  ```json
  {
    "source":  { "url": "...", "title": "..." },
    "channel": { "title": "...", "description": "...", "visibility": "public" },
    "blocks":  [ { "heading": "...", "paragraphs": ["..."], "imageUrl": "https://...", "sourceUrl": "..." } ]
  }
  ```
- 换别的站点：仿照本文件另写一个 `parse-xxx.mjs` 输出同样结构的 JSON，即可直接喂给 `ingest.mjs`。

## 2) 录入 BlocksWiki

先确保后端在跑（`cd api && npm run develop`，默认 `http://localhost:1338`）。

```bash
node ingest.mjs --data out.json \
  [--base http://localhost:1338] \
  [--username mei_seoulhaul] [--password ****] [--email x@example.com] \
  [--visibility public|closed|private] [--force]
```

- **虚假用户**：默认人设 `mei_seoulhaul`（韓系美妝掃貨分享者）。先 `register`，若已存在则 `login`。
- **幂等**：同名 + 同属主的 Channel 会被复用；已存在则默认跳过导入，加 `--force` 才追加 Block。
  connect 天然幂等（pairKey 唯一）。
- **Editor.js content**：每个 block 生成 `header(level2) + image + paragraphs`；封面图与摘要由
  后端 lifecycle 从 content 自动反规范化。
- 运行结束打印用户凭据、Channel slug / documentId、前端路径 `/channel/<slug>`。

## 一条龙示例（本次 OLIVE YOUNG 文章）

```bash
node parse-fetnet.mjs \
  "https://www.fetnet.net/content/cbu/tw/lifecircle/travel/2025/04/OLIVE_YOUNG.html" \
  -o olive.json
node ingest.mjs --data olive.json --base http://localhost:1338
```
