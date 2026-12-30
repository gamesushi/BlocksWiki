'use client';

import { useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { BlockEditor, type BlockEditorHandle } from '@/components/block-editor';
import { TagInput } from '@/components/tag-input';
import { updateBlock } from '@/app/actions/blocks';
import { TemplateSection, useTemplateValidator, type TemplateState } from '@/components/template-section';
import type { EditorJsOutput, TemplateDef } from '@/lib/types';
import type { TagSuggestion } from '@/app/actions/tags';

export function EditBlockForm({
  documentId,
  initialData,
  initialDescription = '',
  initialCoverUrl = '',
  initialTags = [],
  templates = [],
  initialTemplateKey = null,
  initialAttrs = null,
  revision,
  canChangeTemplate = true,
  usageCount = 0,
}: {
  documentId: string;
  initialData: EditorJsOutput;
  initialDescription?: string;
  initialCoverUrl?: string;
  initialTags?: TagSuggestion[];
  templates?: TemplateDef[];
  initialTemplateKey?: string | null;
  initialAttrs?: Record<string, unknown> | null;
  /** 共管内容的当前版本号；有值时保存带上它，并显示"修改说明" */
  revision?: number;
  canChangeTemplate?: boolean;
  /** 这个 Block 被用在几处：改了会同步到那里 */
  usageCount?: number;
}) {
  const router = useRouter();
  const editorRef = useRef<BlockEditorHandle>(null);
  const [coverUrl, setCoverUrl] = useState<string>(initialCoverUrl);
  const [tags, setTags] = useState<string[]>(initialTags.map((t) => t.documentId));
  const [tpl, setTpl] = useState<TemplateState>({ key: initialTemplateKey, attrs: initialAttrs ?? {} });
  const validate = useTemplateValidator(templates, tpl);
  const [summary, setSummary] = useState('');
  const tw = useTranslations('Wiki');
  const t = useTranslations('Form');
  const tBlock = useTranslations('Block');
  const tTag = useTranslations('Tag');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-base-100/70 p-6 backdrop-blur-sm"
      onClick={() => router.push(`/block/${documentId}`)}
    >
      <div
        className="flex h-[80vh] w-full max-w-4xl flex-col rounded-xl border border-primary/40 bg-base-100 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
            e.preventDefault();
            editorRef.current?.submit();
          }
          if (e.key === 'Escape') router.push(`/block/${documentId}`);
        }}
      >
        {/* 题图 + 描述区 */}
        <div className="max-h-[45%] shrink-0 space-y-3 overflow-y-auto border-b border-base-300 px-6 pb-3 pt-5">
          {usageCount > 0 && (
            <p className="bw-tag w-fit px-2.5 py-1 text-xs">{tBlock('editSyncNotice', { count: usageCount })}</p>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-base-content/60">
              {tBlock('coverUrlLabel')}
            </label>
            <input
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder={tBlock('coverUrlPlaceholder')}
              className="bw-input w-full"
            />
          </div>
          <textarea
            defaultValue={initialDescription}
            placeholder="Description"
            rows={2}
            className="w-full resize-none bg-transparent text-sm text-base-content outline-none placeholder:text-base-content/40"
          />
          <div>
            <label className="mb-1 block text-xs font-medium text-base-content/60">
              {tTag('addTags')}
            </label>
            <TagInput value={tags} onChange={setTags} initialTags={initialTags} />
          </div>
          <TemplateSection templates={templates} value={tpl} onChange={setTpl} locked={!!initialTemplateKey || !canChangeTemplate} />
          {revision !== undefined && (
            <div>
              <label className="mb-1 block text-xs font-medium text-base-content/60">{tw('summaryLabel')}</label>
              <input
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                maxLength={200}
                placeholder={tw('summaryPlaceholder')}
                className="bw-input w-full"
              />
            </div>
          )}
        </div>

        {/* Editor.js 编辑器主体 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <BlockEditor
            ref={editorRef}
            embedded
            initialData={initialData}
            initialCoverUrl={initialCoverUrl}
            submitLabel={t('saveChanges')}
            validate={validate}
            onSubmit={(output: EditorJsOutput) =>
              updateBlock(
                documentId,
                output,
                coverUrl.trim(),
                tags,
                tpl.key ? { key: tpl.key, attrs: tpl.attrs } : undefined,
                revision !== undefined ? { baseRevision: revision, summary: summary.trim() } : undefined
              )
            }
            onPublished={() => router.push(`/block/${documentId}`)}
          />
        </div>

        {/* 底部栏 */}
        <div className="flex items-center justify-between border-t border-base-300 px-4 py-3">
          <Link
            href={`/block/${documentId}`}
            className="bw-btn-ghost text-xs"
          >
            {t('cancelBack')}
          </Link>
          <button
            type="button"
            onClick={() => editorRef.current?.submit()}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-content shadow-sm transition-colors hover:bg-primary/90"
          >
            {t('saveChanges')}
          </button>
        </div>
      </div>
    </div>
  );
}
