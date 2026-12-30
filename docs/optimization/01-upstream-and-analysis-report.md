# BlocksWiki 上游调查与优化报告
日期：2026-12-24

## 1. 上游项目调查
结论：**没有找到可以对应的上游 fork 项目。**

证据：
- GitHub API：`gamesushi/BlocksWiki` 的 `fork: false`。
- git 历史：第一次提交是 "Backup: LifeWiki ... full source snapshot"（2026-07-10），没有 upstream 远程，只有 `origin`。
- 全仓库搜索 fork / upstream / notionnext 等字样，只命中构建产物，没有来源声明。
- 代码是 Strapi v5 + Next.js 16 + Editor.js 的自建结构，不是某个现成 Notion 克隆的二次开发。
- 项目定位是 Are.na 式 Block/Channel 知识库，README 里也没有写 Notion。

真正的"上游"是它依赖的框架。它们的更新如下：

| 组件 | 当前 | 最新 | 能否使用 |
|---|---|---|---|
| Strapi（api） | 5.50.0 | 5.68.0 | 能，同一大版本。要先备份 1.7G 的 SQLite，单独做 |
| Next.js | 16.2.10 | 16.5.3 | 能，建议单独升并测试 |
| next-intl | 4.13.2 | 4.17.5 | 已升级 |
| tailwind / daisyui / editorjs / dompurify | 小版本落后 | 见日志 | 已升级 |
| React 19.3、TypeScript 7、eslint 10 | | | 大版本，暂不升 |

若你记得原项目名，告诉我，我再对比。

## 2. 问题分析
**安全**
1. 上传代理没有大小和类型限制，Strapi 返回非 JSON 时会 500。（已修）
2. revalidate 密钥用普通比较，可被计时猜测。（已修）
3. 前端没有安全响应头。（已修）
4. api 依赖审计：91 个漏洞（10 严重、43 高），几乎都来自 Strapi 传递依赖。升级 Strapi 是主要解法。（未修）
5. `.env.example` 已要求显式数据库密码，这点是好的。

**工程**
6. 当前有 149 项改动未提交（约 3000 行新增，含十多个新 API 模块）。丢失风险最大。（需你决定提交）
7. `out.json`（抓取数据）、`.logs/`、`.pids/` 没被忽略。（已修）
8. ESLint 26 个错误：18 个 `no-explicit-any`，8 个 `set-state-in-effect`。（未修）
9. `strapi.ts` 里 `revalidate` 参数声明了但没使用。（未修）
10. `api/.tmp` 有 1.7G（数据库与上传），无备份机制。（未修）
11. `backend/`、`frontend/` 是旧原型，与现行代码不同步，易混淆。（建议归档）
12. Strapi 日志里有 "statement skipped: CREATE INDEX ... messages"，索引可能没建成。（建议排查）
13. 没有自动化测试，只有 `smoke_test.py`。

**正向**：`tsc` 无错误，`next build` 通过；cookie 是 httpOnly；DOMPurify 白名单到位。

## 3. 优化建议（按优先级）
1. 先提交现有改动（建议开分支）。
2. 升级 Strapi 到 5.68，并重新审计。
3. 清理 `any` 与 effect 里的 setState。
4. 排查 messages 表索引未创建。
5. 加数据库备份计划（定时拷贝 `api/.tmp`）。
6. 归档 `backend/`、`frontend/`。
7. 补核心接口的测试。
