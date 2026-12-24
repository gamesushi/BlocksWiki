import type { StrapiDoc } from './strapi';

/** Editor.js OutputData —— 全链路的数据契约，前后端共用 */
export type EditorJsBlockNode = {
  id?: string;
  type: 'paragraph' | 'header' | 'list' | 'quote' | 'image' | string;
  // Editor.js 各工具的 data 结构不一，调用处自行收窄
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>;
};

export type EditorJsOutput = {
  time?: number;
  version?: string;
  blocks: EditorJsBlockNode[];
};

export type UserSummary = {
  id: number;
  username: string;
  isAdmin?: boolean;
  avatarUrl?: string | null;
  bio?: string | null;
};

/** 分类模板字段定义（与 api/src/utils/templates.ts 一致，由 GET /templates 下发） */
export type TemplateFieldType = 'text' | 'longtext' | 'number' | 'enum' | 'multi' | 'tags' | 'path' | 'url';
export type TemplateField = {
  key: string;
  type: TemplateFieldType;
  required?: boolean;
  max?: number;
  min?: number;
  options?: string[];
  readonly?: boolean;
  facet?: 'category' | 'brand' | 'region';
};
export type TemplateDef = { key: string; titleFields: string[]; fields: TemplateField[]; categoryHints?: string[] };

export type TemplateFacets = {
  category: string | null;
  total: number;
  children: { name: string; path: string; count: number }[];
  brands: { name: string; count: number }[];
  regions: { name: string; count: number }[];
};

/** 美妆单品属性。新字段（价格币种、容量、肤质、成分）由用户编辑；评分等来自导入数据，只读。 */
export type ProductAttrs = {
  brand: string | null;
  line: string | null;
  name: string | null;
  series: string | null;
  /** 分类层级路径，如 ["彩妝", "眉彩", "眉筆"] */
  categoryPath: string[];
  categoryTagIds: number[];
  tags: string[];
  rating: number | null;
  reviewCount: number | null;
  bestRating: number;
  region: string | null;
  price: number | string | null;
  sourceSite: string;
  productUrl: string | null;
  currency?: string | null;
  volume?: string | null;
  skinTypes?: string[];
  ingredients?: string[];
  reviews: Array<{ rating?: number; text: string; author?: string; date?: string }>;
};

export type Block = StrapiDoc<{
  content: EditorJsOutput;
  blockType: 'text' | 'image' | 'link' | 'file';
  excerpt: string;
  coverImageUrl: string;
  description?: string | null;
  sourceUrl?: string | null;
  productAttrs?: ProductAttrs | null;
  /** 分类模板 key（beauty 等）；为空是普通 Block */
  templateKey?: string | null;
  /** 板块：beauty / food / travel */
  section?: string | null;
  /** 派生筛选列（浏览页网格用来显示品牌和评分） */
  facetBrand?: string | null;
  facetScore?: number | null;
  facetCategory?: string | null;
  /** 当前访问者对本 Block 的权限（详情接口返回） */
  viewerCan?: BlockPerms;
  /** 乐观锁版本号（共管内容保存时回传） */
  revision?: number;
  /** 共管内容（单品、锁定词条）：编辑留版本，可看历史、可回滚 */
  coManaged?: boolean;
  connectionCount: number;
  commentCount: number;
  /** 点赞数 / 收藏数（由 /reactions/toggle 维护，bootstrap 以 reaction 行为准回填） */
  likeCount?: number;
  saveCount?: number;
  /**
   * 内容立场。subjective=个人看法（进信息流）；objective=词条事实（Wiki 维护，不进信息流）。
   * 后端 schema 的 enum 与这里必须同步 —— 两处类型定义不共享，改一处 TS 不会报错。
   */
  stance?: 'subjective' | 'objective';
  /** 锁定编辑：仅管理员可改动/删除。stance=objective 时后端 lifecycle 自动置 true。 */
  locked?: boolean;
  /** 综合互动分（含新鲜度衰减），Wiki 主观评价槽位的排序依据 */
  rankScore?: number;
  /** block→block 出链计数（正文里链出的 block 数） */
  outgoingLinkCount?: number;
  /** block→block 反链计数（被多少 block 链） */
  incomingLinkCount?: number;
  creatorName: string;
  creator?: UserSummary;
  tags?: Tag[];
}>;

export type Comment = StrapiDoc<{
  body: string;
  authorName: string;
}>;

export type Channel = StrapiDoc<{
  title: string;
  slug: string;
  description: string;
  visibility: 'public' | 'closed' | 'private';
  ownerName: string;
  collaboratorNames?: string[];
  connectionCount: number;
  followerCount?: number;
  owner?: UserSummary;
  tags?: Tag[];
}>;

/** 标签：扁平分类维度，可挂载到 Block 与 Channel */
export type Tag = StrapiDoc<{
  name: string;
  slug: string;
  color?: string | null;
  description?: string | null;
  /** 挂了多少 Block（热门话题榜排序依据） */
  blockCount?: number;
}>;

export type Connection = StrapiDoc<{
  position: number;
  connectorName: string;
  /** 边的源 block（block→channel 或 block→block 均为源） */
  block?: Block;
  /** block→block 边的目标 block；block→channel 边此字段为空 */
  targetBlock?: Block;
  channel?: Channel;
  /** 频道套频道：这条边的内容是一个频道而非 block */
  contentChannel?: Channel;
  connector?: UserSummary;
}>;

/** 评价槽位的取数来源 */
export type OpinionSource =
  | { kind: 'tag'; slug: string }
  | { kind: 'channel'; channelId: string };

/** Wiki item：管理员编排的有序内容单元 */
export type WikiItem =
  /** 文字段（只在写入时出现）：后端会把它存成 Block；带 blockId 表示修改本页已有的那段 */
  | { type: 'text'; content: EditorJsOutput; blockId?: string }
  /** own=true：本页自有的文字段（已存成可复用的 Block）；否则是引用别处的 Block */
  | { type: 'block'; blockId: string; note?: string; own?: boolean }
  | { type: 'channel'; channelId: string; note?: string }
  /**
   * 主观评价槽位。存的是查询描述而不是内容 —— 编排一次，之后排名自己会变，
   * 新发的高赞评价能自动进来。渲染时按 rankScore 倒序，前 topN 条展开、其余折叠。
   */
  | {
      type: 'opinions';
      heading?: string;
      source: OpinionSource;
      topN?: number;
      max?: number;
    };

export type WikiPage = StrapiDoc<{
  title: string;
  slug: string;
  order: number;
  intro?: EditorJsOutput | null;
  items?: WikiItem[];
  published: boolean;
  curatorName?: string;
  parent?: { documentId: string; title: string; slug: string } | null;
  /** 乐观锁版本号，保存时作为 baseVersion 回传 */
  version?: number;
  editPolicy?: 'maintainers' | 'open';
  /** 当前访问者对本页的权限（后端按 id 计算） */
  viewerCan?: WikiPerms;
}>;

export type WikiPerms = { edit: boolean; maintain: boolean; admin: boolean };

export type BlockPerms = { edit: boolean; delete: boolean; admin: boolean };

export type BlockRevisionMeta = {
  version: number;
  action: 'baseline' | 'update' | 'revert';
  summary: string | null;
  editorName: string | null;
  revertedFrom: number | null;
  createdAt: string;
};

export type BlockRevision = BlockRevisionMeta & {
  content: EditorJsOutput | null;
  productAttrs: Record<string, unknown> | null;
  templateKey: string | null;
};

export type WikiRevisionMeta = {
  version: number;
  action: 'create' | 'update' | 'revert' | 'baseline';
  title: string;
  summary: string | null;
  editorName: string | null;
  revertedFrom: number | null;
  createdAt: string;
};

export type WikiRevision = WikiRevisionMeta & {
  intro: EditorJsOutput | null;
  items: WikiItem[] | null;
};

export type WikiTreeNode = {
  documentId: string;
  title: string;
  slug: string;
  order: number;
  published: boolean;
  parentId: string | null;
};

/** DM 会话（dm/conversations 接口返回时附带 otherId/otherName/unread 运行时字段） */
export type Conversation = StrapiDoc<{
  participantAId: number;
  participantBId: number;
  participantAName: string;
  participantBName: string;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  /** 运行时附加：对方用户 id / 用户名 */
  otherId?: number;
  otherName?: string;
  /** 运行时附加：本会话内我的未读数 */
  unread?: number;
}>;

/** DM 单条消息 */
export type Message = StrapiDoc<{
  conversation?: { documentId: string };
  senderId: number;
  senderName: string;
  recipientId: number;
  recipientName: string;
  body: string;
  read: boolean;
}>;

/** 推荐关注的人 */
export type RecommendationUser = {
  id: number;
  username: string;
  followerCount: number;
  mutualScore: number;
};

/** 推荐关注的频道 */
export type RecommendationChannel = {
  documentId: string;
  title: string;
  slug: string;
  ownerName: string;
  connectionCount: number;
  overlap: number;
};

export type ReportTargetType = 'block' | 'channel' | 'comment' | 'user';

/** 举报单 */
export type Report = StrapiDoc<{
  reporterId: number;
  reporterName: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorName: string;
  reason: string;
  detail?: string | null;
  status: 'pending' | 'reviewing' | 'resolved' | 'dismissed';
  handledByName?: string | null;
  handledAt?: string | null;
  note?: string | null;
}>;
