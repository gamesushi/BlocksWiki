/**
 * 单个 Wiki 页：左侧导航树 + 主内容（intro + 解析后的 items）。
 * 草稿仅管理员可见（后端 findOne 对无权者 404）。
 */
import type { Metadata } from 'next';
import Link, { getPathname } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { getWikiTree, getWikiPage, resolveWikiItems } from '@/app/actions/wiki';
import { getAvatarMap } from '@/app/actions/profile';
import { WikiNav } from '@/components/wiki-nav';
import { WikiContent } from '@/components/wiki-content';
import { WikiBacklinks } from '@/components/wiki-backlinks';
import { RenderBlocks } from '@/lib/render-blocks';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = getPathname({ href: `/wiki/${slug}`, locale: loc });
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    alternates: { languages },
  };
}

export default async function WikiPageView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTranslations('Wiki');
  const tn = await getTranslations('Nav');
  const [page, nodes] = await Promise.all([getWikiPage(slug), getWikiTree()]);
  if (!page) notFound();

  const can = page.viewerCan;
  const resolved = await resolveWikiItems(page.items ?? [], slug);

  // 评价槽位首屏作者的头像，一次批量取（每张卡各自去查就是 N+1）
  const opinionAuthors = resolved.flatMap((it) =>
    it.type === 'opinions' ? it.top.map((b) => b.creatorName) : []
  );
  const avatars = await getAvatarMap(opinionAuthors);

  return (
    <main className="px-6 py-10">
      <header className="mb-8 flex items-center gap-4">
        <Link href="/wiki" className="bw-sep hover:text-base-content">← {tn('wiki')}</Link>
        <div className="ml-auto flex items-center gap-2">
          {page.editPolicy === 'open' && <span className="text-xs bw-muted">{t('openEditBadge')}</span>}
          <Link href={`/wiki/${slug}/history`} className="bw-btn-ghost text-xs">
            {t('history')}
          </Link>
          {can?.maintain && (
            <Link href={`/wiki/new?parent=${encodeURIComponent(slug)}`} className="bw-btn-ghost text-xs">
              {t('newChildPage')}
            </Link>
          )}
          {can?.edit && (
            <Link href={`/wiki/${slug}/edit`} className="bw-btn-ghost text-xs">
              {t('edit')}
            </Link>
          )}
        </div>
      </header>

      <div className="grid gap-10 md:grid-cols-[220px_1fr]">
        <aside className="md:sticky md:top-10 md:self-start">
          <WikiNav nodes={nodes} activeSlug={slug} />
        </aside>

        <article className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <h1 className="text-2xl font-medium tracking-tight">{page.title}</h1>
            {!page.published && <span className="text-xs text-warning">{t('draft')}</span>}
          </div>
          {/* curatorName 隐藏：原始用户名（如 mei_seoulhaul）对访客无意义 */}

          {page.intro && (
            <div className="mb-10 border-l-2 border-base-300 pl-4 text-base-content/70">
              <RenderBlocks content={page.intro} />
            </div>
          )}

          {resolved.length === 0 ? (
            <p className="text-sm bw-muted">{t('empty')}</p>
          ) : (
            <WikiContent items={resolved} slug={slug} avatars={avatars} />
          )}

          <WikiBacklinks slug={slug} />
        </article>
      </div>
    </main>
  );
}
