/**
 * 板块：前端的大类（美妆 / 美食 / 旅游）。后端是同一套 Block / Channel / Wiki，
 * 板块只是 Block 上的一个标签（blocks.section），用来分开信息流、浏览页和配色。
 *
 * - 带模板的内容（单品、菜谱、地点）：板块由模板决定，见 template → section。
 * - 普通心得：发布时选择板块；不选则只出现在全站首页。
 */
export const SECTIONS = [
  { key: 'beauty', template: 'beauty' },
  { key: 'food', template: 'recipe' },
  { key: 'travel', template: 'travel' },
] as const;

export type SectionKey = (typeof SECTIONS)[number]['key'];

export function isSection(v: unknown): v is SectionKey {
  return typeof v === 'string' && SECTIONS.some((s) => s.key === v);
}

export function sectionForTemplate(templateKey: unknown): SectionKey | null {
  return SECTIONS.find((s) => s.template === templateKey)?.key ?? null;
}
