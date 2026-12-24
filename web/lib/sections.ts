/**
 * 板块（与 api/src/utils/sections.ts 一致）。
 * 每个板块：入口页 /beauty、/food、/travel；结构化内容用对应模板；配色由 [data-section] 令牌决定。
 */
export const SECTIONS = [
  { key: 'beauty', template: 'beauty', href: '/beauty' },
  { key: 'food', template: 'recipe', href: '/food' },
  { key: 'travel', template: 'travel', href: '/travel' },
] as const;

export type SectionKey = (typeof SECTIONS)[number]['key'];

export function sectionOf(key: string | null | undefined) {
  return SECTIONS.find((s) => s.key === key) ?? null;
}

export function sectionForTemplate(templateKey: string | null | undefined): SectionKey | null {
  return SECTIONS.find((s) => s.template === templateKey)?.key ?? null;
}
