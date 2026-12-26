/** 首发只开放美妆。 */
export const SECTIONS = [
  { key: 'beauty', template: 'beauty' },
] as const;

export type SectionKey = (typeof SECTIONS)[number]['key'];

export function isSection(v: unknown): v is SectionKey {
  return typeof v === 'string' && SECTIONS.some((s) => s.key === v);
}

export function sectionForTemplate(templateKey: unknown): SectionKey | null {
  return SECTIONS.find((s) => s.template === templateKey)?.key ?? null;
}
