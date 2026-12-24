'use client';

import { useState } from 'react';
import Link from '@/i18n/navigation';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { BlockEditor } from '@/components/block-editor';
import { TagInput } from '@/components/tag-input';
import { TemplateSection, useTemplateValidator, type TemplateState } from '@/components/template-section';
import type { TemplateDef } from '@/lib/types';
import { SECTIONS, sectionForTemplate } from '@/lib/sections';

export function PublishForm({
  templates,
  initialTemplate,
  initialSection,
}: {
  templates: TemplateDef[];
  initialTemplate?: string;
  initialSection?: string;
}) {
  const router = useRouter();
  const tp = useTranslations('Publish');
  const tc = useTranslations('Common');
  const tTag = useTranslations('Tag');
  const [tags, setTags] = useState<string[]>([]);
  const [tpl, setTpl] = useState<TemplateState>({
    key: templates.some((x) => x.key === initialTemplate) ? initialTemplate! : null,
    attrs: {},
  });
  const validate = useTemplateValidator(templates, tpl);
  const ts = useTranslations('Section');
  const [section, setSection] = useState<string>(
    SECTIONS.some((s) => s.key === initialSection) ? initialSection! : sectionForTemplate(initialTemplate) ?? ''
  );
  // 选了模板就由模板决定板块（菜谱一定在美食）
  const fixedSection = sectionForTemplate(tpl.key);

  return (
    <main className="w-full px-6 py-10 lg:px-12">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex items-baseline justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">{tp('title')}</h1>
          <Link href="/" className="text-sm bw-muted hover:text-base-content">{tc('back')}</Link>
        </header>
        <div className="mb-4">
          <label className="mb-1 block text-xs font-medium text-base-content/60">{tTag('addTags')}</label>
          <TagInput value={tags} onChange={setTags} />
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2" role="radiogroup" aria-label={ts('pick')}>
          <span className="mr-1 text-xs font-medium text-base-content/60">{ts('pick')}</span>
          {SECTIONS.map((s) => {
            const on = (fixedSection ?? section) === s.key;
            return (
              <button
                key={s.key}
                type="button"
                role="radio"
                aria-checked={on}
                aria-current={on ? 'true' : undefined}
                disabled={!!fixedSection && fixedSection !== s.key}
                onClick={() => setSection(on ? '' : s.key)}
                className="bw-badge py-1 text-xs disabled:opacity-40"
              >
                {ts(`${s.key}.name`)}
              </button>
            );
          })}
        </div>
        <div className="mb-4">
          <TemplateSection templates={templates} value={tpl} onChange={setTpl} />
        </div>
        <BlockEditor
          tags={tags}
          template={tpl.key ? { key: tpl.key, attrs: tpl.attrs } : undefined}
          section={fixedSection ?? (section || undefined)}
          validate={validate}
          onPublished={(documentId) => router.push(`/block/${documentId}`)}
        />
      </div>
    </main>
  );
}
