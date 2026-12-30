/**
 * 拉黑关系的查询helper。
 *
 * 命名提醒：本站的「Block」是内容单元，这里的 user-block 是「屏蔽用户」，两者无关。
 *
 * 屏蔽是**单向记录、双向生效**：A 拉黑 B 之后
 *   · B 不能给 A 发私信、不能关注 A（骚扰方向）
 *   · A 的信息流里不出现 B 的内容（被骚扰方的清净）
 * 所以执行侧的判断一律用 `eitherBlocked`，只查一个方向会漏掉另一半。
 */

const pairKeyOf = (blockerId: number, blockedId: number) => `${blockerId}:${blockedId}`;

/** a 是否拉黑了 b */
export async function hasBlocked(strapi: any, blockerId: number, blockedId: number): Promise<boolean> {
  if (!blockerId || !blockedId) return false;
  const row = await strapi.db.query('api::user-block.user-block').findOne({
    where: { pairKey: pairKeyOf(blockerId, blockedId) },
    select: ['id'],
  });
  return !!row;
}

/** 两人之间存在任一方向的拉黑 —— 交互类动作（私信、关注）用这个判断 */
export async function eitherBlocked(strapi: any, a: number, b: number): Promise<boolean> {
  if (!a || !b) return false;
  const row = await strapi.db.query('api::user-block.user-block').findOne({
    where: { pairKey: { $in: [pairKeyOf(a, b), pairKeyOf(b, a)] } },
    select: ['id'],
  });
  return !!row;
}

/** 我拉黑的人的用户名（用于内容过滤；反规范化在 User.blockedNames 上，这里是权威来源） */
export async function blockedNamesOf(strapi: any, blockerId: number): Promise<string[]> {
  if (!blockerId) return [];
  const rows = await strapi.db.query('api::user-block.user-block').findMany({
    where: { blockerId },
    select: ['blockedName'],
    limit: 1000,
  });
  return rows.map((r: any) => r.blockedName).filter(Boolean);
}

/**
 * 把 blockedNames 同步回 User 上（反规范化）。
 * 前端过滤信息流/评论要用它，走 getSession 一次带出来，
 * 免得每渲染一次就查一遍拉黑表 —— 和 followingNames 是同一套路数。
 */
export async function syncBlockedNames(strapi: any, blockerId: number): Promise<string[]> {
  const names = await blockedNamesOf(strapi, blockerId);
  await strapi.db
    .query('plugin::users-permissions.user')
    .update({ where: { id: blockerId }, data: { blockedNames: names } });
  return names;
}

export { pairKeyOf };
