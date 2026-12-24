# Wiki 客观化 + 主观评价动态编排 —— 开发计划书

> 状态：**Phase 1–5 全部实现并验证通过**
> 日期：2026-08-03
> 影响面：`api/`（Block / WikiPage / WikiRef / 新排序字段）、`web/`（Wiki 渲染、信息流查询、编排器、编辑器内联工具）

## ✅ 已执行：产品条目全部转为客观词条

11.3 万条 `productAttrs` 非空的产品条目已批量设为 `objective` + `locked`
（`scripts/set-product-stance.mjs`，带 `--dry-run` 与 `--revert`，完全可逆）。

结果：**信息流只剩真实评价**（默认列表口径 8 条，就是目前站内全部的社区内容），
产品条目在 Wiki 页、话题页、搜索、频道、个人主页、直接链接里照常可见。

执行前必须先给「刻意要展示客观内容」的三个消费方加显式 opt-in，否则它们会跟着一起变空：

| 消费方 | 为什么要 opt-in |
|---|---|
| `resolveWikiItems` | Wiki 页正文引用的就是产品词条，漏了会渲染成「引用的 Block 已被移除」 |
| `searchBlocks` | 搜索是找到一个词条最直接的路径 |
| `loadUserBlocksPage` | 个人主页是完整档案，不是信息流 |

统一走 `lib/blocks-query.ts` 的 `includeAllStances(qs)`。**这是「默认安全」设计的必然代价**：
默认排除保证了没人会漏加过滤而泄漏到信息流，代价是每个刻意的消费方都得显式声明一次。

## 实施过程中新增的两条决策

1. **话题页（`/tag/<slug>`）保留客观词条**。「不进信息流」约束的是首页三档社会化信息流；
   话题页是浏览/目录型页面，把产品词条排除掉只会让话题页变空，对读者没有好处。
   实现上它走 `/tags/:slug/contents` 自定义接口，天然不经过 `block.find` 的默认过滤 ——
   这一点目前是**巧合而非设计**，若将来要改成排除，需要在该控制器里显式加过滤。

2. **`rankScore` 全量重算必须用 id 游标翻页，不能用 offset**。候选集包含 `rankScore > 0`，
   而重算会把「互动已清零但旧分还在」的行写成 0，这些行当场退出候选集，
   导致 offset 整体前移、后面的行被静默跳过。实测踩过：一次重算只覆盖了应处理行数的十分之一。

3. **Document Service API 不认 `pagination`，只认 `start` / `limit`**。
   `strapi.documents(...).findMany({ pagination: { page, pageSize } })` 会被**静默忽略并返回全表** ——
   不报错、不警告。数据量小的时候完全看不出来（返回 6 条和分页返回 6 条长得一样），
   数据一多就原形毕露：热门话题榜一次吐 226 个标签、标签页一个请求拉 1058 个 block。
   `pagination` 是 REST 层的概念，写控制器时很容易顺手带进 Document Service。

---

## 0. 需求复述（先对齐，这段说错了后面全白做）

1. **Wiki 页 = 客观信息的权威载体**，语义上是「置顶 + 锁帖」的帖子：内容稳定、由管理员策展、普通用户不能改。
2. **Wiki 页里允许出现主观评价**，以 Block 的形式呈现，**但必须有明确标注** —— 读者一眼能分清「这是词条事实」和「这是某个人的看法」。
3. **主观评价的排列是动态的，不是编排死的**：同一类别下按排名取最高的那条（几条）直接展开在前面，其余收起，点击才展开/进详情。
4. **Wiki 的客观信息不进信息流**（首页三档一条都不出现），但**可以被链接** —— 别处引用它、跳转到它都正常。

我的理解补充（如果与你的设想不符，这是最需要先纠正的地方）：

- 「不进信息流」约束的是**客观内容**。主观评价 Block 是社区内容，**照常进信息流**，只是它同时也会出现在 Wiki 页的评价槽位里。
- 「同一类别」我理解为 **Wiki 页里的一个评价槽位**：一页可以有多个槽位（比如「蜜粉」页下分「持久度」「上妆感」两个槽位），每个槽位独立排序。如果你的意思是「一个 Wiki 页就是一个类别，只有一个槽位」，那是本方案的一个特例，不用改设计。
- 「锁帖」我理解为**锁编辑**（只有管理员能改客观 Block），而不是锁访问。是否连评论也一并禁掉，见 §2 待确认第 3 条。

---

## 1. 核心设计决策

### 1.1 给 Block 分层：`stance` 字段

现在所有 Block 都是同一种东西。要把「词条事实」和「个人看法」分开，最小的改动是给 Block 加一个立场字段，而不是新建一套内容类型 —— 后者会让连结图、评论、点赞、搜索全部要写第二遍。

```jsonc
// api/src/api/block/content-types/block/schema.json
"stance": {
  "type": "enumeration",
  "enum": ["subjective", "objective"],
  "default": "subjective"   // 普通用户发的一律是主观，客观是被"提升"上去的
}
```

| | `subjective`（默认） | `objective` |
|---|---|---|
| 进信息流 | ✅ 三档都进 | ❌ 一条都不进 |
| 可被搜索 | ✅ | ✅ |
| 可被连结进频道 | ✅ | ✅ |
| 可被链接 / 直接访问 | ✅ | ✅ |
| 谁能编辑 | 作者本人 | 仅管理员（见 1.2） |
| 在 Wiki 里的呈现 | 带「主观评价」标注 + 署名 | 作为词条正文，无署名 |

**为什么用字段而不是「是否被 Wiki 引用」来判定**：被 Wiki 引用是一个会变的、需要反查的状态，每次信息流查询都要 join 一遍 wiki items 的 JSON —— 既慢又脆。立场是内容自身的属性，写在行上，一个 `filters[stance][$ne]=objective` 就能过滤，还能走索引。

### 1.2 锁定：`locked` 字段

```jsonc
"locked": { "type": "boolean", "default": false }
```

- Block 被标为 `objective` 时**自动 `locked = true`**（lifecycle 里做，不依赖调用方记得传）。
- `locked` 的 Block：`block.update` / `block.delete` / `updateDescription` 全部只认管理员，作者本人也改不动。这是「锁帖」的落地。
- 解锁是管理员的显式动作（降级回 `subjective` 时自动解锁）。

### 1.3 排名：`rankScore` 反规范化字段

「排名最高的在最前面」需要能在**数据库里排序**。当前的互动信号散在 `likeCount / saveCount / commentCount / connectionCount` 四个字段里，每次都在内存里现算意味着必须把候选全捞出来 —— 一个热门类别几百条评价就已经不合适了。

落一个复合分到行上：

```
rankScore = (likeCount × 3 + saveCount × 2 + commentCount × 1 + connectionCount × 1) × freshness

freshness = 1 / (1 + ageInDays / 90)     // 90 天半衰，老评价慢慢让位
```

维护方式（两条腿，缺一不可）：

- **写路径增量**：`reactions/toggle`、评论增删、connect/disconnect 之后顺手重算这一条 Block 的分。成本是一次单行 UPDATE。
- **cron 全量重算**：`freshness` 是随时间连续变化的，不重算就会永远停在写入那天的值。挂进现有的 `config/server.ts` cron（旁边就是 `graphHygiene`），每天一次全表重算。**只算 `stance = 'subjective'` 且有过互动的行**，十万级的 objective/零互动 Block 不参与。

索引：`CREATE INDEX idx_block_rank ON blocks (stance, rank_score DESC)` —— 槽位查询的热路径就是「某类别 + 主观 + 按分倒序」。

> 权重和衰减系数写成 `api/src/utils/rank-score.ts` 里的常量，调参不用改逻辑。

### 1.4 Wiki items 新增动态槽位 `opinions`

现有 `items` 是全静态编排的有序数组。新增第四种 item，它存的不是内容，是**一条查询描述**：

```ts
type WikiItem =
  | { type: 'text';    content: EditorJsOutput }
  | { type: 'block';   blockId: string; note?: string }
  | { type: 'channel'; channelId: string; note?: string }
  | { type: 'opinions';                       // ← 新增：主观评价槽位
      heading?: string;                       // 槽位标题，如「用过的人怎么说」
      source:                                 // 这个类别的评价从哪来
        | { kind: 'tag';     slug: string }
        | { kind: 'channel'; channelId: string };
      topN: number;                           // 直接展开几条，默认 1
      max: number;                            // 槽位最多纳入多少条，默认 20
    };
```

渲染时**实时查询**：`stance=subjective` + 属于该 tag/channel + `hidden≠true`，按 `rankScore` 倒序取 `max` 条。前 `topN` 条完整展开，其余折叠。

**为什么用查询描述而不是让管理员手动挑 Block**：手动挑就不是「动态」了 —— 新发的高赞评价永远进不来，管理员得天天维护。查询描述写一次，排名自己会变。

### 1.5 前台呈现规范（这条是产品诚信，不是样式偏好）

主观评价在 Wiki 页里**必须**同时具备三个信号，缺一不可：

1. **徽标** —— 「主观评价 / Opinion」，与词条正文不同的底色和左边框。
2. **署名** —— 作者头像 + 用户名 + 发表时间，可点进个人页。客观正文**不署名**（它是词条，不是谁的观点）。
3. **可溯源** —— 「查看完整内容 →」跳到 `/block/<id>`，能看到完整正文、评论和它的互动数。

折叠区展开后每条同样带这三个信号，不因为是次要位置就省掉标注。

### 1.6 「不进信息流」的落地点

信息流有三个入口，**三个都要过滤**，漏一个就等于没做：

| 位置 | 现状 | 改动 |
|---|---|---|
| `loadLatestStream` | `/blocks?sort=createdAt:desc` | 加 `filters[stance][$ne]=objective` |
| `loadFollowingStream` | `/connections?...` | 边指向的 block 是 objective 的整条边剔除 |
| `loadForYouStream` | `api::feed.feed.forYou` | 候选打分前先过滤 objective |

**更稳的做法**：在 `block.find` 控制器里做默认过滤（像现在处理 `hidden` 那样），除非请求显式传了 `stance`。这样将来新增任何列表页都默认不会把客观内容漏进去 —— 默认安全，而不是每个调用方都要记得加过滤。Wiki 页和详情页显式传 `stance=objective` 来取。

### 1.7 「可以被链接」的完整兑现

现在 Block 正文里写 `/block/<id>` 会被 `reconcileBlockLinks` 自动建成一条边并维护反链计数。Wiki 页目前不在这套机制里。补两件事：

- **正文可链 Wiki 页**：`block-link-inline-tool` 扩展成也能插入 `/wiki/<slug>`，`reconcileBlockLinks` 识别这类链接。
- **Wiki 页显示反链**：页尾一个「被 N 条内容引用」区块，列出链过来的 Block/Channel。这是 Wiki 作为「权威锚点」的价值体现 —— 不然没人知道这页被多少讨论引用过。

---

## 2. 待你拍板的 4 件事

计划按**方括号里的默认值**继续推进，你不改就按默认做。

1. **排名权重** —— 默认 `赞×3 + 藏×2 + 评论×1 + 连结×1`，90 天衰减。
   备选：把 `productAttrs.rating`（cosme 评分，已有数据）也加进去，让「产品本身评分高」的评价靠前。
   👉 **[默认：只用站内互动信号，不掺 rating]** —— rating 是产品的分，不是这条评价的分，混在一起会让一条零互动的评价因为产品评分高而排到第一。

2. **「类别」的载体** —— 槽位从哪里取评价？
   👉 **[默认：tag 和 channel 两种都支持]**，编排时二选一。tag 适合「蜜粉」这种跨频道的横切类别，channel 适合已经有现成集合的情况。

3. **客观 Block 能不能被评论？**
   👉 **[默认：能评论]** —— 「锁帖」锁的是正文编辑权，不是讨论。评论是读者指出错误的唯一通道，堵死了词条会烂在那儿。
   如果你要的是完全的只读词条，这里改成 `false`，我会在 `comment.create` 里对 `locked` Block 拒绝。

4. **谁能把 Block 提升为客观？**
   👉 **[默认：仅管理员]**，在 Wiki 编排器里勾选，或在 Block 详情页管理员可见的操作里切换。
   备选：作者可以「申请」，进管理员审核队列（现成的 `report` 审核队列可以复用形态）。这会多一个 Phase，先不做。

---

## 3. 分阶段实施

每个 Phase 结束都是可上线的状态，不留半成品。

### Phase 1 — 数据分层（后端，无前台变化）

- Block 加 `stance` / `locked` / `rankScore` 三个字段 + 索引。
- lifecycle：`stance=objective` 时自动 `locked=true`，降级时自动解锁。
- `block.update / delete / updateDescription` 增加 `locked` 校验（仅管理员）。
- `block.find` 默认过滤 `stance=objective`（显式传参可取回）。
- 新增 `POST /blocks/:id/stance`（仅管理员）切换立场。
- `utils/rank-score.ts` + 写路径增量更新 + cron 全量重算。
- bootstrap 幂等回填：现有 Block 全部置 `stance=subjective`、算一次 `rankScore`。

**验收**：现有 113k Block 立场全部为 subjective，信息流内容与改动前完全一致（这一步应该**看不出任何变化**，看得出就是回填错了）；手动把一条 Block 切成 objective，它立刻从三档信息流消失，但直链、搜索、频道页仍能访问；非管理员改它返回 403。

### Phase 2 — Wiki 动态评价槽位（后端 + 渲染）

- `WikiItem` 联合类型加 `opinions`，`isValidItems` 校验放行。
- 新增 `GET /wiki-pages/:slug/opinions?slot=<n>&page=<p>` —— 按槽位描述实时查询排序结果，分页。
  （不塞进 `getContents` 一次返回：槽位可能有几十条，页面首屏只需要 `topN` 条。）
- `resolveWikiItems` 解析 `opinions` 槽位的首屏数据（`topN` 条 + 总数）。
- `WikiContent` 渲染新槽位：`topN` 条完整展开，其余折叠成「另有 N 条评价 ▾」。
- 新组件 `OpinionCard`（徽标 + 署名 + 互动数 + 溯源链接）、`OpinionSlot`（折叠/展开的客户端壳）。

**验收**：一个装了 `opinions` 槽位的 Wiki 页，排名最高的评价在最前且完整可读；给次高的那条点赞让它超过第一，刷新后顺序变了；折叠区点开能看到剩余评价且标注齐全；引用的 Block 被删除后槽位不报错、条数自动少一条。

### Phase 3 — 编排器与管理动线

- `WikiEditor` 支持增删 `opinions` 槽位：选 tag 或 channel、设 `topN` / `max`、写 heading。
- Wiki 编排器里可以把引用的 Block 一键标为客观（调 Phase 1 的 stance 接口）。
- Block 详情页：管理员可见的立场切换 + 「已锁定」状态提示；普通用户看到锁图标和「此内容由 Wiki 维护」说明。

**验收**：管理员全程不碰 API 就能配出一个完整的 Wiki 词条页；被锁的 Block 在详情页对作者本人正确显示为不可编辑。

### Phase 4 — 链接与反链

- `block-link-inline-tool` 支持插入 Wiki 页链接。
- `reconcileBlockLinks` 识别 `/wiki/<slug>`，建立 Block→WikiPage 边。
- Wiki 页尾「被 N 条内容引用」反链区。

**验收**：在一条普通 Block 正文里链到某 Wiki 页，该 Wiki 页尾立刻出现这条反链；删掉那条 Block，反链自动消失。

### Phase 5 — i18n 与收尾

- 新增文案（「主观评价」「另有 N 条」「已锁定」「被引用」等）同步进 11 个语言文件，跑键对齐校验。
- README 功能段更新。
- 两侧生产构建 + 浏览器全流程走查。

---

## 4. 风险与已知坑

| 风险 | 说明 | 对策 |
|---|---|---|
| **回填把存量内容误标** | 113k Block 一旦被误置 `objective`，信息流会瞬间空掉 | 回填只写 `subjective`（等于默认值），不做任何猜测式提升；提升一律是后续的显式管理员动作 |
| **`rankScore` 漂移** | 只做写路径增量，`freshness` 永远停在写入那天 | cron 全量重算是**必需项**不是优化项，Phase 1 必须一起交付 |
| **`opinions` 槽位 N+1** | 每个槽位一次查询，一页多个槽位就是多次往返 | 首屏在 `resolveWikiItems` 里批量并发取，不在渲染组件里逐个 await |
| **`WikiContent` 必须是 Server Component** | 已有教训：改成 client 后数百个 block 过 RSC 序列化边界会丢大字段，表现为「已移除」占位 | 折叠交互放进独立的小客户端壳 `OpinionSlot`，`WikiContent` 本体保持 Server Component |
| **枚举值前后端各写一遍** | 已有教训：`comment_on_block` 通知类型加了后端忘了前端 switch，TS 不报错，通知静默退化 | 加 `stance` 时一次性搜齐：schema enum → 后端类型 → `web/lib/types.ts` → 所有判断分支 |
| **信息流漏过滤** | 三个入口任意一个漏掉，客观内容就会漏进流里 | 过滤下沉到 `block.find` 控制器做默认行为，而不是三个调用方各写一遍 |
| **中文 tag slug 双重编码** | 已有教训：路由参数已是百分号编码，再编码一次后端 404 | 槽位的 tag source 走 `normalizeTagSlug` 同一套处理 |

---

## 5. 不在本次范围

- 客观内容的**版本历史 / 修订对比**（Wiki 的经典能力，但独立成篇，本次只做锁定不做版本）。
- 主观评价的**结构化打分**（星级、维度评分）—— 现在的排名信号来自互动，不来自评分表单。
- 社区**编辑权限分级**（wiki 编辑组、提案-合并流程），当前仍是「管理员唯一」。
- 把 `productAttrs.tags / categoryPath` **回填成真实 Tag 行** —— 这是 `opinions` 槽位按 tag 取内容的前提，数据量大（约 34 万条关系行），建议单独排一次。
