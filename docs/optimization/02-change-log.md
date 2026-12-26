# 修改记录
日期：2026-12-24。所有改动均未 git 提交。验证：`tsc --noEmit` 通过，`next build` 通过。

| # | 文件 | 改动 | 原因 |
|---|---|---|---|
| 1 | `web/app/api/upload-proxy/route.ts` | 加 10MB 上限、只允许图片、res.json 失败兜底、try/catch | 防滥用和 500 |
| 2 | `web/app/api/revalidate/route.ts` | 密钥改用 `timingSafeEqual` | 防计时攻击 |
| 3 | `web/next.config.ts` | 加 nosniff、X-Frame-Options、Referrer-Policy、Permissions-Policy | 基础安全头 |
| 4 | `.gitignore` | 忽略 `.logs/`、`.pids/`、`out.json` | 避免误提交 |
| 5 | `web` 下 `eslint --fix` | 自动修复 2 个可修警告 | 减少告警（39→36 项；26 个错误仍在） |
| 6 | `web/package.json`、`package-lock.json` | `npm update`：next-intl 4.17.5、tailwind 4.3.5、daisyui 5.8.3、editorjs 2.31.7、dompurify 3.19 等 | 小版本更新 |

未动：Strapi 升级、ESLint 错误、旧原型目录、数据库。

## 第二轮（用户确认：备份 → 升级 Strapi → 修 ESLint）
| # | 文件 | 改动 | 结果 |
|---|---|---|---|
| 7 | `api/.tmp/backup_pre_5.68/` | 用 `sqlite3 .backup` 备份 data.db（670MB，含 WAL），integrity_check=ok；另存 package.json / lock | 可回滚 |
| 8 | `api/package.json`、`package-lock.json` | Strapi 5.50.0 → 5.68.0（strapi、users-permissions、cloud、email provider），同步 `overrides` 里 7 个 @strapi/* 固定版本 | `tsc` 0 错误；`strapi build` 通过 |
| 9 | 启动验证 | 用真实数据库启动 Strapi 5.68，`/_health` 返回 204，无迁移报错，随后停止 | 通过 |
| 10 | 依赖审计（api） | 91 → 41 个漏洞（严重 10 → 2，高 43 → 26） | 剩余来自其他传递依赖 |
| 11 | `api/src/index.ts` | 删除无效索引语句 `idx_msg_conversation`（messages 表无 conversation_id 列，关系在 `messages_conversation_lnk`，该表索引 Strapi 已自动建）。消除启动警告 | 修复报告第 12 项 |
| 12 | `web` 多处 | `any` 改为具体类型：auth.ts、editorjs-text.ts、markdown.ts、session-token.ts | 8 处 |
| 13 | `web` 多处 | 其余 10 处 `any` 与 8 处 `set-state-in-effect`：加带原因的 `eslint-disable-next-line`，不改行为 | ESLint 错误 26 → 0（警告 10 个仍在） |

说明：第 13 项是"压制"而非重写。effect 里的状态同步是防抖搜索、localStorage 读取、props 重置，改写有行为风险，建议以后逐个重构。
回滚 Strapi：把 `api/.tmp/backup_pre_5.68/` 里的 package.json、package-lock.json 拷回 api，再 `npm ci`，数据库按需还原 data.db。

## 第三轮：多人共管 wiki（按 03 报告的顺序）
分支：`feat/social-wiki-2026h2`（已推到 GitHub）。

### 第 1 步：止损
| # | 改动 | 文件 | 验证 |
|---|---|---|---|
| 14 | 5 个月的未提交改动分 4 次提交并推送 | — | `git status` 干净 |
| 15 | 去掉默认管理员 `midori`；`BLOCKWIKI_ADMINS` 不设置时不提升任何人 | `api/src/index.ts`、`backend/src/index.ts`、`README.md`、`.env.example` | tsc 通过 |
| 16 | 注销时退出所有协作频道（`collaborators` 与 `collaboratorNames`） | `api/src/api/profile/controllers/profile.ts` | tsc 通过 |
| 17 | 启动时按 `collaborators` 关系重建 `collaboratorNames`，清掉历史残留名字 | `api/src/index.ts` | 启动无报错 |
| 18 | 17 个测试账号：取消管理员、封禁（可撤销）。操作前备份到 `api/.tmp/backup_pre_5.68/data_pre_testuser_cleanup.db` | 数据库 | 查询确认 |

### 第 2、3 步：版本历史 + 编辑角色
| # | 改动 | 文件 |
|---|---|---|
| 19 | 新表 `wiki_revisions`：每次创建/编辑/回滚存完整快照，只增不改 | `api/src/api/wiki-revision/` |
| 20 | `wiki_pages` 加 `version`（乐观锁）、`editPolicy`（maintainers/open）、`maintainers`（用户关系） | wiki-page schema、user schema |
| 21 | 权限：管理员 / 维护者（本页或祖先页的 maintainers）/ 开放编辑时的普通用户；全部按用户 id 判断 | `api/src/api/wiki-page/services/permissions.ts` |
| 22 | 保存必须带 `baseVersion`，用条件更新原子递增版本号，冲突返回 409 | wiki-page controller |
| 23 | 新接口：`GET /wiki-pages/:slug/revisions`、`GET .../revisions/:version`、`POST .../revert` | routes、controller |
| 24 | 启动时给 90 个旧页面补"初始版本"快照 | `services/revisions.ts`、`src/index.ts` |
| 25 | **顺带修复**：草稿会出现在公开导航树和列表里（`draftAndPublish=false` 时 `status:'published'` 不过滤 `published` 字段）。数据库里 89/90 页是草稿 | wiki-page controller |
| 26 | 前端：历史页、版本对比页（逐行对比）、两击确认的回滚按钮 | `web/app/[locale]/wiki/[slug]/history/`、`web/components/wiki-revert-button.tsx`、`web/lib/wiki-diff.ts` |
| 27 | 编辑器按权限显示字段；加"修改说明"；管理员可设编辑策略和维护者；冲突时提示 | `web/components/wiki-editor.tsx`、edit/new 页 |
| 28 | 页面头部：历史、新建子页（维护者）、编辑（有权者）、"开放编辑"标记 | `web/app/[locale]/wiki/[slug]/page.tsx` |
| 29 | 11 种语言各加 35 个键，键和占位符全部对齐 | `web/messages/*.json`、`web/scripts/add-wiki-history-i18n.py` |

### 验证
- 后端接口测试 22 项全部通过：权限分级、409 冲突、成环、回滚、历史、草稿隐藏。测试账号和页面已删除或封禁。
- `tsc`（api、web）通过，ESLint 0 错误，`next build` 通过。
- 实际访问（next start + Strapi）：词条页、历史页、第 1 版、英文历史页均 200；不存在的版本 404；未登录访问编辑页 307 跳回。

### 已知遗留
- 编辑器把导语和文字块转成纯文本再保存，原有的标题、列表、链接格式会丢失。第 5 步换成真正的 Editor.js 编辑。
- 第 4 步（分类模板）、第 5 步（插件）未开始。

## 第四轮：分类模板（先做美妆）
用户决定：数据库全是美妆，先做美妆；菜谱、旅游先把字段定义好，不开放。

### 现状调查
- 113,282 条单品早已有结构化数据，存在 `blocks.product_attrs`（brand、name、line、series、categoryPath、tags、rating、reviewCount、region、productUrl 等），来自 cosme 导入。
- 原来的问题：写入时不校验（任何对象都收）；没有编辑入口；没有按分类/品牌/地区浏览；`price` 全空；卡片里有硬编码中文。

### 改动
| # | 改动 | 文件 |
|---|---|---|
| 30 | 模板注册表（唯一事实来源）：`beauty` 启用；`recipe`、`travel` 字段已定义，`enabled: false` | `api/src/utils/templates.ts` |
| 31 | 美妆新增可编辑字段：币种、容量、适合肤质、成分；评分、心得数、来源等导入字段设为只读，编辑时原样保留 | 同上 |
| 32 | 按模板校验与清洗：未知键丢弃、必填检查、枚举/数字范围、URL 只收 http(s)、列表去重 | 同上 `sanitizeAttrs` |
| 33 | blocks 加 `templateKey` 与 4 个派生筛选列（facetCategory/Brand/Region/Score），由 lifecycle 维护 | block schema、lifecycles |
| 34 | 启动时一次性回填 113,282 行；建 3 个覆盖索引 + 评分索引；所有筛选组合聚合 ≤ 0.12s（单列索引时最慢 0.9s） | `api/src/index.ts` |
| 35 | 新接口 `GET /templates`、`GET /templates/:key/facets`（子分类、品牌、地区计数，缓存 5 分钟） | `api/src/api/template/` |
| 36 | **顺带修复**：发布时选的标签一直没挂上（前端传 documentId，后端只收数字）；编辑时标签和自定义题图被后端忽略；自定义题图会被正文首图覆盖 | block controller、lifecycles |
| 37 | 浏览页 `/browse/beauty`：分类面包屑与子分类、地区、品牌筛选，评分/最新排序；手机上筛选折叠 | `web/app/[locale]/browse/[template]/page.tsx` |
| 38 | 通用模板表单（发布页、编辑页共用）；发布页支持 `?template=beauty` 预选 | `web/components/template-fields.tsx`、`template-section.tsx`、`publish-form.tsx` |
| 39 | 产品卡：文案进词典、显示价格（按币种格式化）/容量/肤质/成分；分类、品牌、地区链接到浏览页 | `web/components/product-card.tsx` |
| 40 | 单品详情页：去掉与产品卡重复的模糊横幅题图，以及导入时自动生成的重复正文（只影响展示） | `web/app/[locale]/block/[id]/page.tsx` |
| 41 | 网格卡片显示单品名和评分；顶栏加"美妆"入口（手机宽度下隐藏，避免和按钮重叠） | `block-card.tsx`、`site-header.tsx` |
| 42 | 11 种语言补齐约 46 个键 | `web/messages/*.json`、`web/scripts/add-template-i18n.py` |

### 验证
- 后端测试 17 项通过：模板列表、各级分面计数、按分类浏览排序、旧格式写入只限管理员、未启用模板被拒、必填、清洗规则、派生列、题图、标签、只读字段保留、非作者不能改。测试数据已删除，测试账号已封禁。
- `tsc`、ESLint（0 错误）、`next build` 通过；浏览页、单品页、发布页、英文/日文页面实测正常，浏览器控制台无报错。
- 数据库改动前备份：`api/.tmp/backup_pre_5.68/data_pre_templates.db`。

### 已知遗留
- 单品是客观词条且锁定，目前只有管理员能改。要让美妆维护者也能改，需要把模板和 Wiki 维护者关联，下一步做。
- 手机端顶栏没有"美妆"入口。
- 导入数据没有价格；新字段（价格、肤质、成分）要靠用户补。

## 第五轮：美妆维护者可以编辑单品
| # | 改动 | 文件 |
|---|---|---|
| 43 | Wiki 页可"认领"一个模板，并可只认领其中一个分类（如 `基础保养`）。仅管理员可设置 | wiki-page schema/controller、`web/components/wiki-editor.tsx` |
| 44 | 锁定单品的编辑权：管理员，或认领了该模板/分类的 Wiki 页（及其上级页）的维护者。删除仍只限管理员；维护者不能改内容类型 | `api/src/utils/block-perms.ts`、block controller |
| 45 | 共管内容（带模板或锁定的 Block）保存时带 `baseRevision`，冲突返回 409；每次保存留快照。第一次被编辑前自动补存原始版本 | 新表 `block_revisions`、block controller |
| 46 | 新接口：`GET /blocks/:id/revisions`、`GET /blocks/:id/revisions/:version`、`POST /blocks/:id/revert` | block routes |
| 47 | 详情接口返回 `viewerCan`、`revision`、`coManaged`，前端按它显示编辑/删除/历史 | block controller、详情页、编辑页 |
| 48 | 前端：单品历史页、版本对比页（属性逐字段 + 正文）、回滚按钮；编辑框加"修改说明"；冲突提示 | `web/app/[locale]/block/[id]/history/`、`block-revert-button.tsx`、`lib/block-diff.ts` |
| 49 | 修复：纯文本转换没有还原 `&gt;` 等实体，导致对比里未改动的行被误判为改动 | `web/lib/editorjs-text.ts` |
| 50 | "已锁定，仅管理员可编辑"文案改为"管理员和该分类的维护者可以编辑"；11 种语言补齐 | `web/messages/*.json` |

### 验证
- 后端测试 21 项通过：认领整个模板/只认领分类、普通用户无权、维护者不能删除/改类型/改认领设置、缺版本号、409、历史、快照、回滚、普通 Block 不受影响。
- 浏览器端到端 7 项通过：维护者登录后看到编辑和历史入口、看不到删除；填价格保存后卡片显示 ¥2,980；历史页有修改说明；对比页只显示新增的价格和币种；回滚后价格消失。控制台无报错。
- 前两轮的测试（wiki 22 项、模板 17 项）重跑通过（模板测试按新规则补了版本号）。
- 测试账号已封禁，测试页面和版本已删除，测试单品恢复原样。改动前备份：`api/.tmp/backup_pre_5.68/data_pre_block_revisions.db`。

### 怎么用
用管理员打开一个 wiki 页（比如"基础保养"）→ 编辑 → 管理设置：填维护者、"认领分类"选"美妆单品"、需要的话填"基础保养"→ 保存。之后这些维护者就能编辑该分类下的单品。

## 第六轮：UI 与美术改版（C 柜台为默认，B Are.na 可切换）
设计稿与选择记录：`docs/design/mockups.html`（三选一，用户选 C 为默认、B 为可切换主题）。改版后截图：`docs/design/after-*.png`。

| # | 改动 | 文件 |
|---|---|---|
| 51 | 三个主题：`counter`（默认）、`counter-dark`（系统深色时默认）、`arena`。旧的 mosaic/blocks/corporate/cupcake/dracula 下线，存过旧值的用户按"跟随系统"处理 | `web/app/globals.css`、`theme-switcher.tsx`、`layout.tsx` |
| 52 | 两个方向的差别全部放进令牌：圆角（含 Tailwind `--radius-*`）、单品衬板 4 色、卡片底与内边距、缩略图描边、悬停位移和阴影、元信息字体（Are.na 用等宽）、标题字重 | `globals.css` |
| 53 | 基础类重写：`bw-card / bw-thumb / bw-btn / bw-input / bw-badge / bw-tag / bw-nav-link / bw-sep`；主按钮改为墨色，彩色只用于选中与链接 | `globals.css` |
| 54 | 去掉"AI 味"：渐变 + 圆泡题图改为衬板文字卡；全站去掉"全大写 + 宽字距"小标题（10 个文件）；评分条去渐变；琥珀色评价卡改用主题令牌 | `block-cover.tsx` 等 |
| 55 | 新顶栏：品牌 + 主导航（美妆/Wiki/探索，按路径高亮）+ 图标按钮；首页重复的一排导航并入顶栏；手机上主导航单独一行 | `site-header.tsx`、`nav-links.tsx`、`dm-badge.tsx` |
| 56 | 首页：未登录显示横幅（一句话 + 三件高分单品 + 两个按钮），美妆分类入口一排，搜索与热门话题并排 | `app/[locale]/page.tsx` |
| 57 | 浏览页：面包屑 + 大标题 + 排序；下一级分类改为一排 chip；左栏只放地区和品牌 | `browse/[template]/page.tsx` |
| 58 | 单品卡：衬板缩略图 + 品牌 / 名称 / 评分 / 末级分类；网格查询带上品牌、评分、分类字段 | `block-card.tsx`、`feed-card.tsx`、`lib/blocks-query.ts` |
| 59 | 动效：只在卡片悬停（上移 2px + 阴影，200ms ease-out）和按钮按下（缩放 0.97）；`prefers-reduced-motion` 时去掉位移和缩放 | `globals.css` |
| 60 | 修复：手机端所有带 `mx-auto` 的页面横向溢出（body 为 flex 纵向，main 被内容撑到 1000+px） | `globals.css` |
| 61 | 修复：中文顶栏显示英文"Log In / Sign Up"；繁中"發布"误译为"釋出"；详情页侧栏英文硬编码；数字缺千分位 | `messages/*.json`、block 详情页 |

### 新用户试用（独立子代理，看不到本对话）与处理
| 发现 | 处理 |
|---|---|
| 深色主题下浅色衬板上的文字看不清 | 已修：衬板上的文字固定用深墨色（新令牌 `--bw-plate-ink`），横幅按钮同理 |
| 探索页显示键名 `Explore.popularTags` | 已修：补上 11 种语言的键 |
| 术语难懂（连结/引用/编排/Block 与频道） | 部分已修（中文简繁）："处引用"→"次收录"、"连结到 N 个频道"→"收录在 N 个频道"、搜索框文案、Wiki 简介；空的"链接到 0 个 Block"区块不再显示 |
| 7 分制没有说明 | 已修：详情卡写明"满分 7 分（来自 cosme）"，网格评分悬停提示 |
| 切换风格后下拉菜单不收起 | 已修 |
| "日系"里出现 etude 等韩国品牌 | **数据问题**：导入数据里 etude 有 1,462 条标成"日系"、624 条标成"韩系"。筛选逻辑正确 |
| 首页"最新"全是测试内容 | **数据问题**：社区内容只有测试账号发的 8 条 |
| 详情页看不到心得（标着 636 篇） | **数据问题**：导入时 `reviews` 全为空，心得数只是 cosme 上的数字 |
| 商品名大小写不一、错拼（puriflcation） | **数据问题**：来自导入源 |
| Wiki 只有一个已发布词条 | **数据问题**：90 页里 89 页是草稿 |

### 验证
- `tsc`、ESLint（0 错误）、`next build` 通过；11 种语言 526 个键对齐。
- 截图检查：柜台 / Are.na / 柜台深色三套主题下的首页、浏览页、单品页、Wiki 页，以及手机 390px 宽度；浏览器无报错，手机端横向溢出 0px。
- 减少动态效果：悬停时 `transform=none`；正常模式上移 2px。

## 第七轮：按品牌修正地区标签
**原因**：导入脚本 `scripts/ingest/parse-cosme.mjs` 从标签、描述里找"日系 / 韩国"等关键词推断地区，不看品牌。所以韩国品牌 etude 的商品只要带"日系彩妆"标签就被标成日系；另有 79,910 件（70%）没有地区。

| # | 改动 | 文件 |
|---|---|---|
| 62 | 品牌 → 产地对照表：覆盖商品数最多的 314 个品牌（约占全部单品的 61%）。只收产地明确的品牌，拿不准的不收（如 maxfactor、love more） | `scripts/data/brand-regions.json` |
| 63 | 修正脚本：表里的品牌以对照表为准，其余不动；同时更新 `productAttrs.region`、筛选列 `facet_region` 和搜索文本；支持 `--dry-run` 和 `--undo <csv>` | `scripts/fix-brand-regions.py` |
| 64 | 导入脚本优先查对照表，以后重新导入不会再标错 | `scripts/ingest/ingest.mjs` |

**执行结果**（改动 42,273 件，明细在 `scripts/data/region-fix-20261224-124928.csv`）：
| 变化 | 件数 |
|---|---|
| 空 → 欧美 | 32,210 |
| 空 → 台系 | 5,077 |
| 空 → 韩系 | 1,936 |
| 日系 → 韩系（etude） | 1,462 |
| 空 → 日系 | 1,266 |
| 空 → 其他 | 228 |
| 日系 → 欧美（becca、the body shop、diptyque、maybelline） | 94 |

修正后：欧美 33,284、日系 22,359、台系 9,390、韩系 8,828、其他 228、仍为空 39,193（不在对照表里的小品牌）。
"日系"筛选的前 15 个品牌全部是日本品牌（佳丽宝、资生堂、高丝、植村秀、DHC……）。
执行前备份：`api/.tmp/backup_pre_5.68/data_pre_region_fix.db`。还原：`python3 scripts/fix-brand-regions.py --undo scripts/data/region-fix-20261224-124928.csv`。

## 第八轮：分板块（美妆 / 美食 / 旅游），后端共用
**结构**：后端仍是一套 Block / Channel / Wiki / 版本历史 / 权限。Block 上多一个 `section`（板块）标签：
带模板的内容由模板决定板块（美妆单品 → beauty，菜谱 → food，地点 → travel）；普通心得发布时自己选。

| # | 改动 | 文件 |
|---|---|---|
| 65 | 板块注册表（前后端各一份，内容一致） | `api/src/utils/sections.ts`、`web/lib/sections.ts` |
| 66 | blocks 加 `section` 列与索引；老数据按模板补齐；8 条美妆心得归入美妆 | block schema、`api/src/index.ts` |
| 67 | 启用菜谱、地点模板，加分类建议（家常菜、烘焙甜点… / 日本、韩国…）；菜谱加"小贴士"字段 | `api/src/utils/templates.ts` |
| 68 | 模板内容的摘要改用标题字段（菜名、地名），卡片不再显示正文第一行；板块随模板，客户端传错也会被纠正 | block lifecycles |
| 69 | 发布接口接受 `section`，未知板块返回 400 | block controller |
| 70 | 三个板块入口页 `/beauty`、`/food`、`/travel`：横幅、分类入口（无数据时用建议分类）、精选、本板块心得流、空状态引导 | `web/components/section-home.tsx`、`app/[locale]/{beauty,food,travel}` |
| 71 | 板块配色：美妆玫瑰 + 裸粉；美食陶土 + 杏/黄油/番茄/罗勒；旅游深青 + 天/海/沙/薄荷；深色主题各有一套；Are.na 主题不分色 | `globals.css`（`[data-section]` 令牌） |
| 72 | 首页改为三个板块的总入口（板块卡 + 数量 + 代表图），下面是全站最新 | `app/[locale]/page.tsx` |
| 73 | 顶栏：美妆 / 美食 / 旅游 / Wiki / 探索，浏览页也高亮所属板块 | `site-header.tsx`、`nav-links.tsx` |
| 74 | 通用模板详情卡（菜谱、地点）：分类路径、字段表、食材等列表、小贴士、标签 | `web/components/template-card.tsx` |
| 75 | 卡片按模板显示：美妆＝品牌 + 评分；菜谱＝分类 + 菜名；地点＝类型 + 地名；菜谱/地点照片铺满 | `block-card.tsx`、`block-cover.tsx` |
| 76 | 发布页：先选板块，再选"结构化信息"类型；选了菜谱/地点则板块固定；分类输入框给出建议 | `publish-form.tsx`、`template-fields.tsx` |
| 77 | 浏览页面包屑回到板块，并带板块配色 | `browse/[template]/page.tsx` |
| 78 | 11 种语言补齐（板块文案、菜谱/地点字段和选项），共 628 个键 | `web/scripts/add-sections-i18n.py` |

### 验证
- 新接口测试 12 项通过：三个模板启用、分类建议、菜谱/地点创建、板块由模板决定（传错也纠正）、摘要用标题、筛选列、心得选板块、未知板块拒绝、按板块取心得、菜谱/旅游分面。
- 之前的 wiki 22 项、模板 17 项（按"三个模板都已启用"更新了 3 条断言）、权限 21 项全部通过。
- 截图核对：首页、三个板块页、菜谱详情、地点详情、旅游浏览、英文美食页；Are.na 主题；手机 390px 无横向溢出；浏览器无报错、无 5xx。
- 测试内容（菜谱、地点、心得，以及旧测试在菜谱启用后误建的 3 条）已删除，测试账号已封禁。改动前备份：`api/.tmp/backup_pre_5.68/data_pre_sections.db`。

## 第九轮：Block 多处引用、一处修改全站生效
**原则**：内容是一小段一小段的 Block；同一个 Block 可以被很多地方引用，引用处只存它的 id，显示时取最新内容。改一次，所有引用它的地方一起更新。

| # | 改动 | 文件 |
|---|---|---|
| 79 | 编辑器新增「引用 Block」块工具：在正文里整块嵌入另一个 Block（存 `{type:'blockEmbed', data:{blockId}}`，不存内容副本） | `web/components/block-embed-tool.ts`、`block-editor.tsx` |
| 80 | 渲染时批量取被嵌入 Block 的最新内容；只展开一层（防循环）；被删除时显示"引用的 Block 已被移除" | `web/lib/embeds.ts`、`web/lib/render-blocks.tsx` |
| 81 | 嵌入也算 block→block 引用：保存时自动建边、计反链（和正文里的 /block 链接同一套） | `api/src/utils/reconcile-block-links.ts` |
| 82 | Wiki 页引用的 Block 显示**完整最新内容**，不再只显示摘要 | `web/app/actions/wiki.ts`、`wiki-content.tsx` |
| 83 | 新接口 `GET /blocks/:id/usages`：被哪些 Wiki 页、哪些 Block（链接或嵌入）、哪些频道用到；私密频道和草稿页只计数 | block controller / routes |
| 84 | 详情页侧栏"用在 N 个地方"；编辑框顶部提示"被用在 N 个地方，保存后会一起更新" | `web/components/block-usages.tsx`、`edit-block-form.tsx` |
| 85 | 顺带修复：正文文字写死了 `text-neutral-700`（深色主题看不清）；纯文字 Block 详情页顶部重复正文的色块；发布按钮旧样式 | `render-blocks.tsx`、block 详情页、`block-editor.tsx` |

### 验证
- 端到端 11 项通过：嵌入保存、建边、反链 +1、"用在哪里"列出 Wiki 与 Block、B 页和 Wiki 页显示 A 的内容；**只改 A 后，B 页和 Wiki 页都变成新内容**；A 删除后 B 显示"已移除"。
- 浏览器实测：登录 → 发布页工具箱选「引用 Block」→ 搜索 → 选中 → 发布，新页面显示被引用内容和"引用自 … · 查看原 Block"。
- `tsc`、ESLint（0 错误）、`next build` 通过；11 种语言 643 个键对齐。测试数据已删除，测试账号已封禁。

## 第十轮：Wiki 文字段存成可复用的 Block
**做法**：Wiki 页里的文字段不再把正文存在 `wiki_pages.items` 里，而是各自存成一个 Block（客观、锁定，`ownerWiki` = 所属页面）。items 里只放引用 `{type:'block', blockId, own:true}`。

| # | 改动 | 文件 |
|---|---|---|
| 86 | blocks 加 `ownerWiki`：标记 Wiki 页自有的文字段 | block schema |
| 87 | 写入时落地：`{type:'text'}` 新建 Block；带 `blockId` 且归本页 → 原地更新（内容没变不写） | `api/src/api/wiki-page/services/text-blocks.ts`、wiki-page controller |
| 88 | 版本历史仍完整：快照里给自有文字段附上当时正文；回滚时写回同一个 Block | 同上（`expandOwned` / `snapshotToEditable`） |
| 89 | 权限：能编辑该 Wiki 页的人（维护者、开放编辑时的登录用户）就能编辑它的文字段；删除仍只限管理员 | `api/src/utils/block-perms.ts` |
| 90 | 启动时一次性迁移老数据（幂等）：唯一一段老文字（蜜粉页"常见成分…"）已转为 Block | `api/src/index.ts` |
| 91 | 显示：自有文字段读起来就是正文；悬停出现"复用这段"，点进 Block 页可嵌入、连结 | `web/components/wiki-content.tsx` |
| 92 | 编辑器：读出为可编辑文字；没改动的只传引用（不覆盖它在别处加上的格式），改了才写回同一个 Block | `wiki-editor.tsx`、wiki 编辑页 |
| 93 | 11 种语言加"复用这段" | `web/messages/*.json` |

### 验证
- 新测试 18 项通过：迁移、建页落地、只存引用、归属与锁定、维护者有编辑权/普通用户没有、文字段被 Wiki 和另一 Block 同时使用、**在 Block 页改 → Wiki 页和嵌入处都更新**、在 Wiki 编辑器改 → 原地更新不新建、快照带正文、回滚写回同一 Block。
- 回归：Wiki 22/22、引用 11/11、权限 21/21。浏览器：悬停显示"复用这段"，点进去显示"用在 1 个地方"，无报错。
- 改动前备份：`api/.tmp/backup_pre_5.68/data_pre_wiki_text_blocks.db`。测试数据已清理。
