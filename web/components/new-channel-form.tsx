'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { createChannel } from '@/app/actions/channels';
import { TagInput } from '@/components/tag-input';

export function NewChannelForm() {
  const t = useTranslations('Channel');
  const tc = useTranslations('Common');
  const tTag = useTranslations('Tag');
  const [state, action, pending] = useActionState(createChannel, null);

  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input
        name="title"
        placeholder={tc('newChannelPlaceholder')}
        className="bw-input w-44"
      />
      <select
        name="visibility"
        defaultValue="public"
        className="bw-select"
      >
        <option value="public">{t('public')}</option>
        <option value="private">{t('private')}</option>
      </select>
      <div className="w-full">
        <label className="mb-1 block text-xs text-base-content/60">{tTag('addTags')}</label>
        <TagInput name="tags" />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="bw-btn"
      >
        {pending ? t('creating') : t('create')}
      </button>
      {state?.error && <span className="text-xs text-error">{state.error}</span>}
    </form>
  );
}
