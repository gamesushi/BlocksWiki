'use client';

import { useState } from 'react';
import Link from '@/i18n/navigation';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { BlockEditor } from '@/components/block-editor';
import { TagInput } from '@/components/tag-input';

export default function PublishPage() {
  const router = useRouter();
  const tp = useTranslations('Publish');
  const tc = useTranslations('Common');
  const tTag = useTranslations('Tag');
  const [tags, setTags] = useState<string[]>([]);

  return (
    <main className="w-full px-6 py-10 lg:px-12">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex items-baseline justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">{tp('title')}</h1>
          <Link href="/" className="text-sm bw-muted hover:text-base-content">{tc('back')}</Link>
        </header>
        <div className="mb-4">
          <label className="mb-1 block text-xs font-medium text-base-content/60">
            {tTag('addTags')}
          </label>
          <TagInput value={tags} onChange={setTags} />
        </div>
        <BlockEditor
          tags={tags}
          onPublished={(documentId) => router.push(`/block/${documentId}`)}
        />
      </div>
    </main>
  );
}
