import { readFile } from 'node:fs/promises';
import { headers } from 'next/headers';
import { cache } from 'react';
import { previewAliases } from './jpkr-preview';
import type { Comment } from './types';

export type DiscussionEntry = Pick<Comment, 'documentId' | 'authorName' | 'createdAt' | 'body'> & {
  sample?: true;
};

// 只从本机读取预览数据，不向 Strapi 写入样例或修改评论的原始时间。
async function readLocal<T>(path: string): Promise<Record<string, T>> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) ?? {};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Invalid preview file', path);
    return {};
  }
}

const roles = new Set(previewAliases.values());
type PreviewProfile = { displayName: string; bio: string; avatarUrl: string };

export const localDiscussion = cache(async () => {
  if (process.env.JPKR_PREVIEW !== '1' || process.env.STRAPI_URL !== 'http://127.0.0.1:1339') return null;
  const h = await headers();
  const host = h.get('host');
  if (host !== '127.0.0.1:3001' && host !== 'localhost:3001') return null;
  if ((h.get('x-forwarded-host') ?? host) !== host) return null;

  const [times, input, cards] = await Promise.all([
    readLocal<Record<string, string>>('.local/jpkr-comment-times.json'),
    readLocal<DiscussionEntry[]>('.local/jpkr-discussion-samples.json'),
    readLocal<PreviewProfile>('.local/jpkr-discussion-profiles.json'),
  ]);
  // 预览角色只存在于本机文件中。头像内嵌，避免放入公开的静态目录。
  const profiles = new Map<string, PreviewProfile>();
  for (const [handle, card] of Object.entries(cards)) {
    if (roles.has(handle) || !/^[a-z][a-z0-9_]{2,29}$/.test(handle)) continue;
    if (typeof card?.displayName !== 'string' || !card.displayName.trim() ||
        typeof card.bio !== 'string' || !card.bio.trim() ||
        !/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(card.avatarUrl)) continue;
    profiles.set(handle, { displayName: card.displayName, bio: card.bio, avatarUrl: card.avatarUrl });
  }
  const samples: Record<string, DiscussionEntry[]> = {};
  const counts: Record<string, number> = {};
  for (const [id, rows] of Object.entries(input)) {
    if (!Array.isArray(rows) || !times[id]) continue;
    samples[id] = rows.filter(c => c && (roles.has(c.authorName) || profiles.has(c.authorName)) && typeof c.body === 'string'
      && /^sample-[a-z0-9-]+$/.test(c.documentId) && Number.isFinite(Date.parse(c.createdAt)))
      .map(({ authorName, documentId, body, createdAt }) => ({ authorName, documentId, body, createdAt, sample: true }));
    counts[id] = samples[id].length;
  }
  return { times, samples, counts, profiles };
});
