/** 首发只开放美妆。 */
export const SECTIONS = [
  { key: 'beauty', template: 'beauty', href: '/' },
] as const;

export type SectionKey = (typeof SECTIONS)[number]['key'];

export function sectionOf(key: string | null | undefined) {
  return SECTIONS.find((s) => s.key === key) ?? null;
}

export function sectionForTemplate(templateKey: string | null | undefined): SectionKey | null {
  return SECTIONS.find((s) => s.template === templateKey)?.key ?? null;
}
