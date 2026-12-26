'use client';

/**
 * Wiki 页编排器。按权限显示字段：
 *   内容（标题、导语、items）—— 有编辑权的人；
 *   位置与发布 —— 维护者；
 *   编辑策略、维护者名单、删除 —— 管理员。
 * 编辑模式保存时带 baseVersion，别人先保存过会提示冲突。
 * items 支持三种：文本（纯文本→editorjs 段落）、Block 引用、Channel 引用；可增删、上下排序。
 * Block/Channel 通过搜索现有内容挑选（复用 searchBlocks/searchChannels）。
 */
import { useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { searchBlocks, searchChannels } from '@/app/actions/search';
import { createWikiPage, updateWikiPage, deleteWikiPage } from '@/app/actions/wiki';
import { textToContent } from '@/lib/editorjs-text';
import type { WikiItem, WikiPerms, WikiTreeNode } from '@/lib/types';

export type EditorItem =
  /** blockId/original：本页已有的文字段（存成 Block 的那段）及加载时的文字，用来判断有没有改动 */
  | { type: 'text'; text: string; blockId?: string; original?: string }
  | { type: 'block'; blockId: string; label: string; note: string }
  | { type: 'channel'; channelId: string; label: string; note: string }
  /**
   * 主观评价槽位：编排的是"从哪取、取多少"，不是具体内容。
   * sourceKind + sourceValue 是扁平化的表单形态，保存时组装回 { kind, slug|channelId }。
   */
  | {
      type: 'opinions';
      heading: string;
      sourceKind: 'tag' | 'channel';
      sourceValue: string;
      label: string;
      topN: number;
      max: number;
    };

export function WikiEditor({
  mode,
  documentId,
  slug,
  nodes,
  initial,
  baseVersion = 0,
  can = { edit: true, maintain: true, admin: false },
  settings,
  templates = [],
}: {
  mode: 'new' | 'edit';
  documentId?: string;
  slug?: string;
  nodes: WikiTreeNode[];
  baseVersion?: number;
  can?: WikiPerms;
  settings?: {
    editPolicy: 'maintainers' | 'open';
    maintainers: string[];
    templateKey?: string | null;
    templateCategory?: string | null;
  };
  /** 可认领的分类模板（管理员设置用） */
  templates?: { key: string; name: string }[];
  initial: {
    title: string;
    introText: string;
    published: boolean;
    parent: string | null;
    order: number;
    items: EditorItem[];
  };
}) {
  const router = useRouter();
  const t = useTranslations('Wiki');
  const tc = useTranslations('Common');
  const te = useTranslations('Errors');
  const [title, setTitle] = useState(initial.title);
  const [introText, setIntroText] = useState(initial.introText);
  const [published, setPublished] = useState(initial.published);
  const [parent, setParent] = useState<string>(initial.parent ?? '');
  const [order, setOrder] = useState(initial.order);
  const [items, setItems] = useState<EditorItem[]>(initial.items);
  const [summary, setSummary] = useState('');
  const [editPolicy, setEditPolicy] = useState<'maintainers' | 'open'>(settings?.editPolicy ?? 'maintainers');
  const [maintainersText, setMaintainersText] = useState((settings?.maintainers ?? []).join(', '));
  const [claimKey, setClaimKey] = useState(settings?.templateKey ?? '');
  const [claimCategory, setClaimCategory] = useState(settings?.templateCategory ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // 内容搜索选择器状态
  const [pick, setPick] = useState<null | 'block' | 'channel'>(null);
  const [pickQuery, setPickQuery] = useState('');
  const [pickResults, setPickResults] = useState<{ id: string; label: string }[]>([]);
  const [picking, setPicking] = useState(false);

  const move = (i: number, dir: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const remove = (i: number) => setItems((prev) => prev.filter((_, k) => k !== i));
  const addText = () => setItems((prev) => [...prev, { type: 'text', text: '' }]);
  const addOpinions = () =>
    setItems((prev) => [
      ...prev,
      { type: 'opinions', heading: '', sourceKind: 'tag', sourceValue: '', label: '', topN: 1, max: 20 },
    ]);
  const setItemField = (i: number, patch: Partial<EditorItem>) =>
    setItems((prev) => prev.map((it, k) => (k === i ? ({ ...it, ...patch } as EditorItem) : it)));

  const runPick = (kind: 'block' | 'channel', q: string) => {
    setPickQuery(q);
    if (!q.trim()) {
      setPickResults([]);
      return;
    }
    setPicking(true);
    startTransition(async () => {
      if (kind === 'block') {
        const res = await searchBlocks(q, 1);
        setPickResults(res.blocks.map((b) => ({ id: b.documentId, label: b.excerpt || tc('emptyBlock') })));
      } else {
        const res = await searchChannels(q);
        setPickResults(res.map((c) => ({ id: c.documentId, label: c.title })));
      }
      setPicking(false);
    });
  };

  const addPicked = (id: string, label: string) => {
    if (pick === 'block') setItems((prev) => [...prev, { type: 'block', blockId: id, label, note: '' }]);
    else if (pick === 'channel') setItems((prev) => [...prev, { type: 'channel', channelId: id, label, note: '' }]);
    setPick(null);
    setPickQuery('');
    setPickResults([]);
  };

  const toWikiItems = (): WikiItem[] =>
    items
      .map((it): WikiItem | null => {
        if (it.type === 'text') {
          // 没改动的已有文字段：只传引用，不重写那个 Block（它可能在别处被改得更丰富，纯文本会丢格式）
          if (it.blockId && it.text === it.original) return { type: 'block', blockId: it.blockId, own: true };
          const content = textToContent(it.text);
          if (!content.blocks.length) return null;
          return it.blockId ? { type: 'text', content, blockId: it.blockId } : { type: 'text', content };
        }
        if (it.type === 'block') return { type: 'block', blockId: it.blockId, note: it.note || undefined };
        if (it.type === 'opinions') {
          if (!it.sourceValue) return null; // 没选来源的空槽位不落库
          return {
            type: 'opinions',
            heading: it.heading || undefined,
            source:
              it.sourceKind === 'tag'
                ? { kind: 'tag', slug: it.sourceValue }
                : { kind: 'channel', channelId: it.sourceValue },
            topN: it.topN,
            max: it.max,
          };
        }
        return { type: 'channel', channelId: it.channelId, note: it.note || undefined };
      })
      .filter((x): x is WikiItem => x !== null);

  const save = () => {
    setError(null);
    if (!title.trim()) {
      setError(t('titleRequired'));
      return;
    }
    startTransition(async () => {
      const content = {
        title: title.trim(),
        intro: introText.trim() ? textToContent(introText) : null,
        items: toWikiItems(),
      };
      // 只发送自己有权改的字段，避免整次保存因越权字段被拒
      const structure = can.maintain ? { published, parent: parent || null, order } : {};
      const admin = can.admin
        ? {
            editPolicy,
            maintainers: maintainersText.split(/[,，\s]+/).map((n) => n.trim()).filter(Boolean),
            templateKey: claimKey || null,
            templateCategory: claimKey ? claimCategory.trim() || null : null,
          }
        : {};
      const result =
        mode === 'new'
          ? await createWikiPage({ ...content, published, parent: parent || null, order })
          : await updateWikiPage(documentId!, slug!, {
              ...content,
              ...structure,
              ...admin,
              baseVersion,
              summary: summary.trim() || undefined,
            });
      if (result.ok) router.push(`/wiki/${result.slug}`);
      else setError(result.error);
    });
  };

  const onDelete = () => {
    if (mode !== 'edit' || !documentId) return;
    startTransition(async () => {
      const r = await deleteWikiPage(documentId);
      if (r.ok) router.push('/wiki');
      else setError(r.error ?? te('deleteFailedShort'));
    });
  };

  const inputCls = 'w-full rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content outline-none transition focus:border-primary';

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="mb-8 text-lg font-medium tracking-tight text-base-content">
        {mode === 'new' ? t('editorNew') : t('editorEdit')}
      </h1>

      <div className="space-y-4">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('pageTitlePlaceholder')} className={inputCls} />

        <textarea
          value={introText}
          onChange={(e) => setIntroText(e.target.value)}
          placeholder={t('introPlaceholder')}
          rows={3}
          className={`${inputCls} resize-none`}
        />

        {can.maintain && (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2 text-base-content/70">
            {t('parentLabel')}
            <select value={parent} onChange={(e) => setParent(e.target.value)} className="rounded-lg border border-base-300 px-2 py-1.5 text-sm text-base-content">
              <option value="">{t('topLevel')}</option>
              {nodes
                .filter((n) => n.documentId !== documentId)
                .map((n) => (
                  <option key={n.documentId} value={n.documentId}>
                    {n.title}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-base-content/70">
            {t('orderLabel')}
            <input
              type="number"
              value={order}
              onChange={(e) => setOrder(Number(e.target.value) || 0)}
              className="w-16 rounded-lg border border-base-300 px-2 py-1.5 text-sm text-base-content"
            />
          </label>
          <label className="flex items-center gap-2 text-base-content/70">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
            {t('publishLabel')}
          </label>
        </div>
        )}

        {mode === 'edit' && can.admin && (
          <fieldset className="space-y-3 rounded-lg border border-base-300 p-4 text-sm">
            <legend className="px-1 text-xs text-base-content/60">{t('adminSettings')}</legend>
            <label className="flex items-center gap-2 text-base-content/70">
              {t('editPolicyLabel')}
              <select
                value={editPolicy}
                onChange={(e) => setEditPolicy(e.target.value as 'maintainers' | 'open')}
                className="rounded-lg border border-base-300 px-2 py-1.5 text-sm text-base-content"
              >
                <option value="maintainers">{t('editPolicyMaintainers')}</option>
                <option value="open">{t('editPolicyOpen')}</option>
              </select>
            </label>
            <label className="block text-base-content/70">
              {t('maintainersLabel')}
              <input
                value={maintainersText}
                onChange={(e) => setMaintainersText(e.target.value)}
                placeholder={t('maintainersPlaceholder')}
                className={`${inputCls} mt-1`}
              />
            </label>
            {templates.length > 0 && (
              <div className="space-y-2 border-t border-base-300 pt-3">
                <label className="flex items-center gap-2 text-base-content/70">
                  {t('claimTemplateLabel')}
                  <select
                    value={claimKey}
                    onChange={(e) => setClaimKey(e.target.value)}
                    className="rounded-lg border border-base-300 px-2 py-1.5 text-sm text-base-content"
                  >
                    <option value="">{t('claimTemplateNone')}</option>
                    {templates.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                {claimKey && (
                  <label className="block text-base-content/70">
                    {t('claimCategoryLabel')}
                    <input
                      value={claimCategory}
                      onChange={(e) => setClaimCategory(e.target.value)}
                      placeholder={t('claimCategoryPlaceholder')}
                      className={`${inputCls} mt-1`}
                    />
                  </label>
                )}
                <p className="text-xs text-base-content/50">{t('claimHint')}</p>
              </div>
            )}
          </fieldset>
        )}
      </div>

      <h2 className="bw-sep mb-3 mt-10">{t('contentArrange')}</h2>
      <ul className="space-y-3">
        {items.map((it, i) => (
          <li key={i} className="rounded-lg border border-base-300 bg-base-100 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] text-base-content/40">
                {it.type === 'text'
                  ? t('itemText')
                  : it.type === 'block'
                    ? 'Block'
                    : it.type === 'opinions'
                      ? t('itemOpinions')
                      : t('itemChannel')}
              </span>
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => move(i, -1)} className="px-1 text-base-content/40 hover:text-base-content">↑</button>
                <button type="button" onClick={() => move(i, 1)} className="px-1 text-base-content/40 hover:text-base-content">↓</button>
                <button type="button" onClick={() => remove(i)} className="px-1 text-base-content/30 hover:text-error">✕</button>
              </span>
            </div>
            {it.type === 'text' ? (
              <textarea
                value={it.text}
                onChange={(e) => setItemField(i, { text: e.target.value })}
                placeholder={t('textPlaceholder')}
                rows={3}
                className={`${inputCls} resize-none`}
              />
            ) : it.type === 'opinions' ? (
              /* 评价槽位：编排的是查询描述，不是具体内容 */
              <div className="space-y-2">
                <input
                  value={it.heading}
                  onChange={(e) => setItemField(i, { heading: e.target.value })}
                  placeholder={t('opinionsHeadingPlaceholder')}
                  className={`${inputCls} text-sm`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={it.sourceKind}
                    onChange={(e) => setItemField(i, { sourceKind: e.target.value as 'tag' | 'channel' })}
                    className="rounded-lg border border-base-300 px-2 py-1.5 text-xs text-base-content"
                  >
                    <option value="tag">{t('sourceTag')}</option>
                    <option value="channel">{t('sourceChannel')}</option>
                  </select>
                  <input
                    value={it.sourceValue}
                    onChange={(e) => setItemField(i, { sourceValue: e.target.value, label: e.target.value })}
                    placeholder={
                      it.sourceKind === 'tag' ? t('sourceTagPlaceholder') : t('sourceChannelPlaceholder')
                    }
                    className={`${inputCls} flex-1 text-xs`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-base-content/60">
                  <label className="flex items-center gap-1.5">
                    {t('topNLabel')}
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={it.topN}
                      onChange={(e) => setItemField(i, { topN: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
                      className="w-14 rounded-lg border border-base-300 px-2 py-1 text-xs text-base-content"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    {t('maxLabel')}
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={it.max}
                      onChange={(e) => setItemField(i, { max: Math.max(1, Math.min(100, Number(e.target.value) || 20)) })}
                      className="w-16 rounded-lg border border-base-300 px-2 py-1 text-xs text-base-content"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div>
                <p className="mb-1 truncate text-sm text-base-content/80">{it.label}</p>
                <input
                  value={it.note}
                  onChange={(e) => setItemField(i, { note: e.target.value })}
                  placeholder={t('notePlaceholder')}
                  className={`${inputCls} text-xs`}
                />
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* 添加控件 */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={addText} className="rounded-full border border-base-300 px-3 py-1.5 text-xs text-base-content/70 hover:border-primary">{t('addText')}</button>
        <button type="button" onClick={() => { setPick('block'); setPickQuery(''); setPickResults([]); }} className="rounded-full border border-base-300 px-3 py-1.5 text-xs text-base-content/70 hover:border-primary">+ Block</button>
        <button type="button" onClick={() => { setPick('channel'); setPickQuery(''); setPickResults([]); }} className="rounded-full border border-base-300 px-3 py-1.5 text-xs text-base-content/70 hover:border-primary">{t('addChannel')}</button>
        <button type="button" onClick={addOpinions} className="rounded-full border border-base-300 px-3 py-1.5 text-xs text-base-content/70 hover:border-primary">{t('addOpinions')}</button>
      </div>

      {pick && (
        <div className="mt-3 rounded-lg border border-base-300 bg-base-100 p-3">
          <input
            autoFocus
            value={pickQuery}
            onChange={(e) => runPick(pick, e.target.value)}
            placeholder={pick === 'block' ? t('searchBlockPlaceholder') : t('searchChannelPlaceholder')}
            className={inputCls}
          />
          <ul className="mt-2 max-h-48 overflow-y-auto">
            {picking && <li className="px-2 py-1.5 text-xs text-base-content/40">{t('searching')}</li>}
            {!picking && pickQuery.trim() && pickResults.length === 0 && (
              <li className="px-2 py-1.5 text-xs text-base-content/40">{t('noMatch')}</li>
            )}
            {pickResults.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => addPicked(r.id, r.label)}
                  className="block w-full truncate rounded px-2 py-1.5 text-left text-sm text-base-content hover:bg-base-200"
                >
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === 'edit' && (
        <label className="mt-8 block text-sm text-base-content/70">
          {t('summaryLabel')}
          <input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            maxLength={200}
            placeholder={t('summaryPlaceholder')}
            className={`${inputCls} mt-1`}
          />
        </label>
      )}

      {error && <p className="mt-4 text-sm text-error">{error}</p>}
      <div className="mt-8 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={isPending}
          className="rounded-full bg-primary px-5 py-2 text-sm text-primary-content disabled:opacity-40"
        >
          {isPending ? tc('saving') : tc('save')}
        </button>
        {mode === 'edit' && can.admin && (
          <button
            type="button"
            onClick={onDelete}
            disabled={isPending}
            className="rounded-full border border-base-300 px-4 py-2 text-xs text-base-content/40 hover:border-error/50 hover:text-error"
          >
            {t('deletePage')}
          </button>
        )}
      </div>
    </main>
  );
}
