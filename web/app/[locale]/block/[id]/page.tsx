/**
 * Block 详情页：are.na 风格双栏布局。
 * 左侧 = 内容区（正文）；右侧 = 信息栏（元数据 / 描述 / 操作 / 关联频道 / 评论）。
 */
import type { Metadata } from 'next';
import Link, { getPathname } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { TimeAgo } from '@/components/time-ago';
import { getSession } from '@/app/actions/auth';
import { deleteBlock } from '@/app/actions/blocks';
import { getComments } from '@/app/actions/comments';
import { getMyReactionState } from '@/app/actions/reactions';
import { getAvatarMap } from '@/app/actions/profile';
import { strapiFetch, type StrapiResponse } from '@/lib/strapi';
import { RenderBlocks } from '@/lib/render-blocks';
import { collectEmbedIds, fetchEmbeds } from '@/lib/embeds';
import { getBlockUsages } from '@/app/actions/blocks';
import { BlockUsages } from '@/components/block-usages';
import { sourceHost } from '@/lib/markdown';
import { ConnectButton } from '@/components/connect-button';
import { DeleteButton } from '@/components/delete-button';
import { BlockDescription } from '@/components/block-description';
import { BlockCover } from '@/components/block-cover';
import { CommentSection } from '@/components/comment-section';
import { previewAliases } from '@/lib/jpkr-preview';
import { localDiscussion } from '@/lib/jpkr-discussion';
import { ReactionBar } from '@/components/reaction-bar';
import { StanceToggle } from '@/components/stance-toggle';
import { ReportButton } from '@/components/report-button';
import { TagChips } from '@/components/tag-chips';
import { ProductCard } from '@/components/product-card';
import { TemplateCard } from '@/components/template-card';
import { getTemplate } from '@/app/actions/templates';
import type { Block, Connection } from '@/lib/types';

export const dynamic = 'force-dynamic';

// 只折叠与字段完全相同的自动摘要，不按标题、段落前缀删除作者正文。
function isCatalogueSummary(block: Block) {
  const attrs = block.productAttrs;
  if (!attrs || block.content?.blocks?.length !== 1) return false;
  const first = block.content.blocks[0];
  const summary = [attrs.brand, attrs.name, attrs.volume, attrs.ingredients?.join('、')].join(' · ');
  return first.type === 'paragraph' && first.data?.text === summary;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Editor.js data 结构不固定
function extractProductImage(content: { blocks?: Array<{ type: string; data?: Record<string, any> }> } | null | undefined): string | null {
  if (!content?.blocks) return null;
  for (const block of content.blocks) {
    if (block.type === 'image') {
      return block.data?.file?.url ?? block.data?.url ?? null;
    }
  }
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = getPathname({ href: `/block/${id}`, locale: loc });
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
    alternates: { languages },
  };
}

export default async function BlockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('Block');
  const tc = await getTranslations('Common');
  const tw = await getTranslations('Wiki');

  let block: Block;
  try {
    block = (
      await strapiFetch<StrapiResponse<Block>>(
        `/blocks/${id}?populate[tags][fields][0]=name&populate[tags][fields][1]=slug&populate[tags][fields][2]=color`,
        {
          tags: [`block:${id}`],
          revalidate: 300,
        }
      )
    ).data;
  } catch {
    notFound();
  }

  const connQs = new URLSearchParams({
    'filters[block][documentId][$eq]': id,
    'filters[channel][$notNull]': 'true',
    'fields[0]': 'connectorName',
    'sort[0]': 'createdAt:desc',
    'populate[channel][fields][0]': 'title',
    'populate[channel][fields][1]': 'slug',
  });

  // block→block 出链：本 block 正文里链出的 block
  const outgoingQs = new URLSearchParams({
    'filters[block][documentId][$eq]': id,
    'filters[targetBlock][$notNull]': 'true',
    'fields[0]': 'connectorName',
    'sort[0]': 'createdAt:desc',
    'populate[targetBlock][fields][0]': 'documentId',
    'populate[targetBlock][fields][1]': 'excerpt',
    'populate[targetBlock][fields][2]': 'blockType',
  });
  // block→block 反链：链到本 block 的 block
  const incomingQs = new URLSearchParams({
    'filters[targetBlock][documentId][$eq]': id,
    'fields[0]': 'connectorName',
    'sort[0]': 'createdAt:desc',
    'populate[block][fields][0]': 'documentId',
    'populate[block][fields][1]': 'excerpt',
    'populate[block][fields][2]': 'blockType',
  });

  const [connectionsRes, outgoingRes, incomingRes, session, comments, myReaction] = await Promise.all([
    strapiFetch<StrapiResponse<Connection[]>>(`/connections?${connQs}`, {
      tags: [`block:${id}`],
      revalidate: 300,
    }),
    strapiFetch<StrapiResponse<Connection[]>>(`/connections?${outgoingQs}`, {
      tags: [`block:${id}`],
      revalidate: 300,
    }),
    strapiFetch<StrapiResponse<Connection[]>>(`/connections?${incomingQs}`, {
      tags: [`block:${id}`],
      revalidate: 300,
    }),
    getSession(),
    getComments(id),
    getMyReactionState(id),
  ]);
  const connections = connectionsRes.data;
  const outgoingLinks = outgoingRes.data;
  const incomingLinks = incomingRes.data;
  const tpl = block.templateKey && block.templateKey !== 'beauty' ? await getTemplate(block.templateKey) : null;
  const [embeds, usages] = await Promise.all([fetchEmbeds(collectEmbedIds(block.content)), getBlockUsages(block.documentId)]);
  const me = session?.me ?? null;
  const myChannels = session?.channels ?? [];
  const isAuthor = !!me && me.username === block.creatorName;
  const isLocked = !!block.locked;
  // 权限以后端算好的 viewerCan 为准（含分类维护者）；接口没返回时退回旧规则
  const canEdit = block.viewerCan ? block.viewerCan.edit : isLocked ? !!me?.isAdmin : isAuthor;
  const canDelete = block.viewerCan ? block.viewerCan.delete : canEdit;
  const productImage = block.productAttrs && (!block.templateKey || block.templateKey === 'beauty')
    ? block.coverImageUrl || extractProductImage(block.content)
    : null;
  // The first image also lives in revision history. Only omit an uncaptioned duplicate of the card photo.
  const first = block.content?.blocks?.[0];
  const body = productImage && first?.type === 'image' && !first.data.caption &&
    (first.data.file?.url ?? first.data.url) === productImage
    ? { ...block.content, blocks: block.content.blocks.slice(1) }
    : block.content;
  const productDiscussion = block.templateKey === 'beauty' && !!block.productAttrs;
  const previewDiscussion = productDiscussion && process.env.JPKR_PREVIEW === '1';
  const preview = previewDiscussion ? await localDiscussion() : null;
  const times = preview?.times[block.documentId];
  const extra = preview?.samples[block.documentId]?.filter(c => !session?.blockedNames.includes(c.authorName));
  const entries = extra?.length ? [...comments, ...extra].sort((a, b) =>
    Date.parse(times?.[a.documentId] ?? a.createdAt) - Date.parse(times?.[b.documentId] ?? b.createdAt)
  ) : comments;
  const commentAvatars = await getAvatarMap(entries
    .filter(c => !preview?.profiles.has(c.authorName))
    .map(c => c.authorName));
  for (const { authorName } of extra ?? []) {
    const card = preview?.profiles.get(authorName);
    if (card) commentAvatars[authorName] = { displayName: card.displayName, avatarUrl: card.avatarUrl };
  }
  const discussion = (
    <CommentSection
      blockId={block.documentId}
      initialComments={entries}
      me={me?.username ?? null}
      avatars={commentAvatars}
      simulatedAuthors={previewDiscussion ? [...previewAliases.values()] : undefined}
      localPreview={!!preview}
      previewTimes={times}
    />
  );

  return (
    <main data-section={block.section ?? undefined} className="px-6 py-10">
      {/* 顶栏 */}
      <div className="mx-auto mb-8 flex max-w-screen-xl items-center justify-between">
        <Link href="/" className="text-sm bw-muted hover:text-base-content">{tc('backHome')}</Link>
        <span className="flex items-center gap-2">
          {/* 锁定后编辑权收归管理员：作者本人也看不到编辑/删除入口，
              而不是让他点了才吃一个 403 */}
          {canEdit ? (
            <>
              <Link
                href={`/block/${block.documentId}/edit`}
                className="bw-btn-ghost text-xs"
              >
                {t('edit')}
              </Link>
              {canDelete && (
                <DeleteButton
                  label={t('delete')}
                  confirmLabel={t('confirmDelete')}
                  action={deleteBlock.bind(null, block.documentId)}
                  redirectTo="/"
                />
              )}
            </>
          ) : (
            !isAuthor && <ReportButton type="block" id={block.documentId} />
          )}
          {block.coManaged && (
            <Link href={`/block/${block.documentId}/history`} className="bw-btn-ghost text-xs">
              {tw('history')}
            </Link>
          )}
          {me?.isAdmin && (
            <StanceToggle
              blockId={block.documentId}
              initialStance={block.stance === 'objective' ? 'objective' : 'subjective'}
            />
          )}
        </span>
      </div>

      {/* 题图 hero：有 coverImageUrl 显示真图，否则按标题自动生成美术字题图 */}
      {/* 单品已在产品卡里展示原图，不再重复一张放大模糊的横幅 */}
      {/* 只有真的有题图才显示横幅；纯文字 Block 的横幅只会把正文再重复一遍 */}
      {!block.templateKey && !block.productAttrs && block.coverImageUrl && (
        <div className="bw-thumb mx-auto mb-8 h-52 max-w-screen-xl">
          <BlockCover block={block} size="hero" className="h-full w-full" />
        </div>
      )}

      {/* 双栏主体 */}
      <div className="mx-auto grid max-w-screen-xl gap-12 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── 左：内容区 ── */}
        <article className="min-w-0">
          {/* 产品卡片：有结构化属性时优先展示 */}
          {block.templateKey && block.templateKey !== 'beauty' && tpl && block.productAttrs && (
            <TemplateCard
              template={tpl}
              attrs={block.productAttrs as unknown as Record<string, unknown>}
              imageUrl={block.coverImageUrl}
            />
          )}
          {block.productAttrs && (!block.templateKey || block.templateKey === 'beauty') && (
            <ProductCard
              attrs={block.productAttrs}
              imageUrl={productImage}
            />
          )}
          {!isCatalogueSummary(block) && <RenderBlocks content={body} embeds={embeds} />}
          {productDiscussion && <div className="mt-10">{discussion}</div>}
        </article>

        {/* ── 右：信息侧栏 ── */}
        <aside className="min-w-0 space-y-8">
          {/* 描述 */}
          {/* 锁定后描述也归管理员改 —— 用 canEdit 而不是 isAuthor，
              否则会出现"输入框在、保存报 403"的假入口 */}
          <BlockDescription
            blockId={block.documentId}
            initialDescription={block.description ?? ''}
            isAuthor={canEdit}
          />

          {/* 客观词条的身份说明：读者要知道这不是某个人的看法，而且为什么改不了 */}
          {block.stance === 'objective' && (
            <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-base-content/70">
              <p className="font-medium text-primary">{tw('objectiveNotice')}</p>
              {isLocked && <p className="mt-0.5 text-base-content/50">{tw('lockedNotice')}</p>}
            </div>
          )}

          {/* 元数据 */}
          <div className="space-y-1.5 text-xs bw-muted">
            {block.creatorName && <p>
              {t('by')}{' '}
              <Link href={`/user/${block.creatorName}`} className="text-base-content/60 hover:text-base-content">
                {block.creatorName}
              </Link>
            </p>}
            <p>
              {t('publishedOn')} <TimeAgo date={block.createdAt} />
            </p>
            {block.sourceUrl &&
              (() => {
                const h = sourceHost(block.sourceUrl);
                return h ? (
                  <p>
                    {tc('source')}{' '}
                    <a href={block.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-base-content/60 hover:text-base-content">
                      {h}
                    </a>
                  </p>
                ) : null;
              })()}
          </div>

          {/* 标签 */}
          <TagChips tags={block.tags} />

          {/* 互动：点赞 / 收藏 */}
          <ReactionBar
            blockId={block.documentId}
            initialLikeCount={block.likeCount ?? 0}
            initialSaveCount={block.saveCount ?? 0}
            initialLiked={myReaction.liked}
            initialSaved={myReaction.saved}
            canReact={!!me}
            size="md"
          />

          {/* Connect 按钮 */}
          {me && (
            <ConnectButton blockId={block.documentId} myChannels={myChannels} />
          )}

          {/* 分隔线 */}
          <div className="border-t border-base-300/60" />

          {/* 关联频道 */}
          <div>
            <h2 className="mb-3 bw-sep">
              {t('connectedToCount', { count: connections.length })}
            </h2>
            <ul className="space-y-2">
              {connections.map((conn) =>
                conn.channel ? (
                  <li key={conn.documentId}>
                    <Link
                      href={`/channel/${conn.channel.slug}`}
                      className="block rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content/80 transition-colors duration-150 hover:border-base-content/40"
                    >
                      {conn.channel.title}
                      <span className="mt-0.5 block text-[11px] bw-muted">
                        {t('connectedBy', { name: conn.connectorName ?? '' })}
                      </span>
                    </Link>
                  </li>
                ) : null
              )}
            </ul>
          </div>

          {/* block→block 出链：没有就不显示，避免一列"0 个"的空区块 */}
          {outgoingLinks.length > 0 && (
          <div>
            <h2 className="mb-3 bw-sep">
              {t('linksToCount', { count: outgoingLinks.length })}
            </h2>
              <ul className="space-y-2">
                {outgoingLinks.map((conn) =>
                  conn.targetBlock ? (
                    <li key={conn.documentId}>
                      <Link
                        href={`/block/${conn.targetBlock.documentId}`}
                        className="block rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content/80 transition-colors duration-150 hover:border-base-content/40"
                      >
                        {conn.targetBlock.excerpt || t('untitled')}
                      </Link>
                    </li>
                  ) : null
                )}
              </ul>
          </div>
          )}

          {/* block→block 反链：没有就不显示，避免一列"0 个"的空区块 */}
          {incomingLinks.length > 0 && (
          <div>
            <h2 className="mb-3 bw-sep">
              {t('linkedFromCount', { count: incomingLinks.length })}
            </h2>
              <ul className="space-y-2">
                {incomingLinks.map((conn) =>
                  conn.block ? (
                    <li key={conn.documentId}>
                      <Link
                        href={`/block/${conn.block.documentId}`}
                        className="block rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content/80 transition-colors duration-150 hover:border-base-content/40"
                      >
                        {conn.block.excerpt || t('untitled')}
                      </Link>
                    </li>
                  ) : null
                )}
              </ul>
          </div>
          )}

          {/* 用在哪里：改这个 Block，这些地方一起更新 */}
          {usages && usages.total > 0 && <BlockUsages usages={usages} />}

          {/* 评论 */}
          {!productDiscussion && discussion}
        </aside>
      </div>
    </main>
  );
}
