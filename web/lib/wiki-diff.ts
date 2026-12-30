/**
 * Wiki 版本对比：把一版快照摊平成若干行文字，再做逐行 LCS 对比。
 * 不追求字符级精度，目标是让人一眼看出"哪段加了、哪段删了"。
 */
import { contentToText } from './editorjs-text';
import type { WikiItem, WikiRevision } from './types';

export type DiffLine = { kind: 'same' | 'add' | 'del'; text: string };

export type DiffLabels = {
  title: string;
  intro: string;
  text: string;
  block: string;
  channel: string;
  opinions: string;
};

function itemLines(it: WikiItem, L: DiffLabels): string[] {
  switch (it.type) {
    case 'text':
      return contentToText(it.content)
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => `${L.text}: ${l}`);
    case 'block':
      return [`${L.block}: ${it.blockId}${it.note ? ` · ${it.note}` : ''}`];
    case 'channel':
      return [`${L.channel}: ${it.channelId}${it.note ? ` · ${it.note}` : ''}`];
    case 'opinions': {
      const src = it.source?.kind === 'tag' ? `#${it.source.slug}` : `channel:${(it.source as { channelId?: string })?.channelId ?? ''}`;
      return [`${L.opinions}: ${it.heading ?? ''} ${src}`.trim()];
    }
    default:
      return [];
  }
}

export function revisionLines(r: Pick<WikiRevision, 'title' | 'intro' | 'items'> | null, L: DiffLabels): string[] {
  if (!r) return [];
  const lines = [`${L.title}: ${r.title ?? ''}`];
  for (const l of contentToText(r.intro).split('\n')) if (l.trim()) lines.push(`${L.intro}: ${l}`);
  for (const it of r.items ?? []) lines.push(...itemLines(it, L));
  return lines;
}

/** 逐行最长公共子序列对比。Wiki 页通常几十行，O(n·m) 足够。 */
export function diffLines(a: string[], b: string[]): DiffLine[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'del', text: a[i++] });
    } else {
      out.push({ kind: 'add', text: b[j++] });
    }
  }
  while (i < n) out.push({ kind: 'del', text: a[i++] });
  while (j < m) out.push({ kind: 'add', text: b[j++] });
  return out;
}
