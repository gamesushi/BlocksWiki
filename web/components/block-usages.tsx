/**
 * 详情页侧栏："用在 N 个地方"。改这个 Block，下面列出的地方都会显示新内容。
 * 同步服务端组件。
 */
import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import type { BlockUsages as Usages } from '@/app/actions/blocks';

export function BlockUsages({ usages }: { usages: Usages }) {
  const t = useTranslations('Block');
  const groups: { label: string; items: { href: string; text: string }[] }[] = [
    { label: t('usedInWiki'), items: usages.wiki.map((w) => ({ href: `/wiki/${w.slug}`, text: w.title })) },
    {
      label: t('usedInBlocks'),
      items: usages.blocks.map((b) => ({ href: `/block/${b.documentId}`, text: b.excerpt || b.documentId })),
    },
    { label: t('usedInChannels'), items: usages.channels.map((c) => ({ href: `/channel/${c.slug}`, text: c.title })) },
  ].filter((g) => g.items.length > 0);

  return (
    <section>
      <h2 className="bw-sep mb-1">{t('usedIn', { count: usages.total })}</h2>
      <p className="mb-3 text-xs text-base-content/50">{t('usedInHint')}</p>
      <div className="space-y-3">
        {groups.map((g) => (
          <div key={g.label}>
            <h3 className="mb-1 text-xs text-base-content/45">{g.label}</h3>
            <ul className="space-y-1">
              {g.items.slice(0, 8).map((it) => (
                <li key={it.href}>
                  <Link href={it.href} className="line-clamp-1 text-sm text-base-content/80 hover:text-base-content">
                    {it.text}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {usages.hidden > 0 && <p className="text-xs text-base-content/45">{t('usedInHidden', { count: usages.hidden })}</p>}
      </div>
    </section>
  );
}
