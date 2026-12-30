/**
 * Tag.blockCount 的运行时维护。
 *
 * 计数以 blocks_tags_lnk 关系表为准，一条 SQL 全表重算 —— tags 是低基数表（数百条），
 * 单次重算是毫秒级。真正的风险是调用频率：批量 ingest 会在几分钟内写入十万级 block，
 * 每条都触发一次重算就废了。所以这里做去抖：短时间内的多次请求合并成一次延迟执行。
 *
 * 精确性权衡：延迟窗口内热门话题榜的计数可能短暂偏旧（最多几秒），
 * 换来的是写入路径不被计数维护拖慢。bootstrap 每次启动也会重算一次兜底。
 */
const DEBOUNCE_MS = 5000;

let timer: NodeJS.Timeout | null = null;

const RECOMPUTE_SQL = `UPDATE tags SET block_count =
  (SELECT COUNT(*) FROM blocks_tags_lnk l WHERE l.tag_id = tags.id)`;

export function scheduleTagCountRefresh(strapi: any): void {
  if (timer) return; // 已有待执行的重算，本次合并进去
  timer = setTimeout(async () => {
    timer = null;
    try {
      await strapi.db.connection.raw(RECOMPUTE_SQL);
    } catch (err: any) {
      strapi.log.warn(`[tagCounts] 重算失败：${err?.message}`);
    }
  }, DEBOUNCE_MS);
  // 别让这个定时器把进程钉住（Strapi 优雅退出时不必等它）
  timer.unref?.();
}
