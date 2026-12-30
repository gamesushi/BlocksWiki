/**
 * 共管 Block 的版本对比：正文摊平成文字行 + 模板属性每个字段一行，再逐行对比（复用 wiki 的 LCS）。
 */
import { contentToText } from './editorjs-text';
import type { BlockRevision } from './types';

export { diffLines, type DiffLine } from './wiki-diff';

function attrValue(v: unknown, path: boolean): string {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.map(String).join(path ? ' / ' : ', ');
  if (typeof v === 'object') return '';
  return String(v);
}

/**
 * @param fields 字段 key → 展示名与是否为分类路径（只列出可编辑字段；只读的导入字段不参与对比）
 */
export function blockRevisionLines(
  r: Pick<BlockRevision, 'content' | 'productAttrs'> | null,
  fields: Record<string, { label: string; path: boolean }>,
  bodyLabel: string
): string[] {
  if (!r) return [];
  const lines: string[] = [];
  const attrs = r.productAttrs ?? {};
  for (const [key, { label, path }] of Object.entries(fields)) {
    const v = attrValue((attrs as Record<string, unknown>)[key], path);
    if (v) lines.push(`${label}: ${v}`);
  }
  for (const l of contentToText(r.content).split('\n')) if (l.trim()) lines.push(`${bodyLabel}: ${l}`);
  return lines;
}
