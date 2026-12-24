/**
 * Block 综合互动分 —— Wiki 主观评价槽位「排名最高的排最前」的排序依据。
 *
 * 为什么要落成行上的字段而不是查询时现算：现算意味着必须把候选全捞进内存
 * 再排序，一个热门类别几百条评价就已经不合适了。落成字段才能让数据库
 * 走索引排序 + 分页（idx_block_rank）。
 *
 * 分数 = 加权互动量 × 新鲜度衰减
 *   加权互动量：赞权重最高（明确的认可），收藏次之（有用但私人），
 *              评论与被连结各算一份（引发讨论 / 被别人收进频道都是价值信号）。
 *   新鲜度：90 天半衰。老评价不会被抹掉，只是慢慢给新评价让位。
 *
 * 调参改这里的常量即可，逻辑不用动。
 */
export const RANK_WEIGHTS = {
  like: 3,
  save: 2,
  comment: 1,
  connection: 1,
} as const;

/** 新鲜度半衰期（天）：age = HALF_LIFE_DAYS 时衰减系数为 0.5 */
export const HALF_LIFE_DAYS = 90;

export type RankInputs = {
  likeCount?: number | null;
  saveCount?: number | null;
  commentCount?: number | null;
  connectionCount?: number | null;
  createdAt?: string | Date | null;
};

/** 新鲜度系数 ∈ (0, 1]，随内容变老单调递减 */
export function freshness(createdAt: string | Date | null | undefined, now = Date.now()): number {
  if (!createdAt) return 1;
  const ms = createdAt instanceof Date ? createdAt.getTime() : Date.parse(String(createdAt));
  if (!Number.isFinite(ms)) return 1;
  const ageDays = Math.max(0, (now - ms) / 86_400_000);
  return 1 / (1 + ageDays / HALF_LIFE_DAYS);
}

export function computeRankScore(inputs: RankInputs, now = Date.now()): number {
  const engagement =
    (inputs.likeCount ?? 0) * RANK_WEIGHTS.like +
    (inputs.saveCount ?? 0) * RANK_WEIGHTS.save +
    (inputs.commentCount ?? 0) * RANK_WEIGHTS.comment +
    (inputs.connectionCount ?? 0) * RANK_WEIGHTS.connection;
  if (engagement <= 0) return 0;
  // 保留 4 位小数：足够区分排序，又不会让浮点噪声制造无意义的 UPDATE
  return Math.round(engagement * freshness(inputs.createdAt, now) * 10_000) / 10_000;
}

/**
 * 重算单个 Block 的分并回写（写路径增量维护：点赞/评论/连结之后调用）。
 * 失败只警告不抛 —— 排序分是派生数据，不该让主流程因为它失败。
 * 分值没变就不写，避免触发无意义的 lifecycle 级联。
 */
export async function refreshBlockRankScore(strapi: any, documentId: string): Promise<void> {
  try {
    const block = await strapi.documents('api::block.block').findOne({
      documentId,
      fields: [
        'documentId',
        'likeCount',
        'saveCount',
        'commentCount',
        'connectionCount',
        'rankScore',
        'createdAt',
      ],
    });
    if (!block) return;
    const next = computeRankScore(block as RankInputs);
    if (Math.abs((block.rankScore ?? 0) - next) < 0.0001) return;
    await strapi.documents('api::block.block').update({
      documentId,
      data: { rankScore: next },
    });
  } catch (err: any) {
    strapi.log.warn(`[rankScore] 重算失败 ${documentId}：${err?.message}`);
  }
}

/**
 * 全量重算（cron 每日一次 + bootstrap 兜底）。
 *
 * 为什么全量重算是必需项而不是优化项：freshness 随时间连续变化，
 * 只做写路径增量的话，一条再没人互动过的 Block 的分会永远停在写入那天，
 * 排序会越来越偏。
 *
 * 只算「主观 + 有过互动」的行：objective 不参与槽位排序，零互动的行分恒为 0，
 * 十万级存量里绝大多数属于后者，扫描但不写入。
 *
 * **必须用 id 游标翻页，不能用 offset**：候选集包含 `rankScore > 0` 这个条件，
 * 而重算会把「互动已清零但旧分还在」的行写成 0 —— 这些行当场退出候选集，
 * 后面所有行的 offset 就整体前移，offset 翻页会静默跳过它们。
 * 实测踩过：一次重算只覆盖了应处理行数的十分之一，日志报的数字比实际少一个量级。
 */
export async function recomputeAllRankScores(strapi: any): Promise<number> {
  const now = Date.now();
  const PAGE = 500;
  let cursor = 0;
  let updated = 0;

  for (;;) {
    const rows = await strapi.db.query('api::block.block').findMany({
      where: {
        id: { $gt: cursor },
        stance: 'subjective',
        $or: [
          { likeCount: { $gt: 0 } },
          { saveCount: { $gt: 0 } },
          { commentCount: { $gt: 0 } },
          { connectionCount: { $gt: 0 } },
          { rankScore: { $gt: 0 } },
        ],
      },
      select: [
        'id',
        'likeCount',
        'saveCount',
        'commentCount',
        'connectionCount',
        'rankScore',
        'createdAt',
      ],
      orderBy: { id: 'asc' },
      limit: PAGE,
    });
    if (rows.length === 0) break;

    for (const row of rows as any[]) {
      const next = computeRankScore(row, now);
      if (Math.abs((row.rankScore ?? 0) - next) < 0.0001) continue;
      // 走 db.query 而非 document service：这是纯派生字段的批量回写，
      // 不需要触发 lifecycle（触发反而会引起 searchText/内链协调的无谓级联）
      await strapi.db.query('api::block.block').update({
        where: { id: row.id },
        data: { rankScore: next },
      });
      updated++;
    }
    cursor = (rows[rows.length - 1] as any).id;
  }
  return updated;
}
