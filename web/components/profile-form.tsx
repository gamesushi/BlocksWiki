'use client';

import { useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Avatar } from '@/components/avatar';
import { updateProfile } from '@/app/actions/profile';

const BIO_MAX = 280;

/**
 * 资料编辑：头像 + 简介。
 * 头像走 /api/upload-proxy（JWT 留在 httpOnly cookie 里，前端 JS 拿不到 token），
 * 上传成功先只更新预览，真正落库仍在"保存"时统一提交 —— 避免用户选完图反悔却已经改掉了。
 */
export function ProfileForm({
  username,
  initialAvatarUrl,
  initialBio,
  initialDisplayName,
}: {
  username: string;
  initialAvatarUrl: string | null;
  initialBio: string | null;
  initialDisplayName: string | null;
}) {
  const t = useTranslations('Profile');
  const tErr = useTranslations('Errors');
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [bio, setBio] = useState(initialBio ?? '');
  const [displayName, setDisplayName] = useState(initialDisplayName ?? '');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  const pickAvatar = async (file: File) => {
    setError(null);
    setSaved(false);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('files', file);
      const res = await fetch('/api/upload-proxy', { method: 'POST', body: form });
      if (!res.ok) throw new Error();
      const [uploaded] = await res.json();
      if (!uploaded?.url) throw new Error();
      setAvatarUrl(uploaded.url);
    } catch {
      setError(tErr('imageUploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const save = () => {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const res = await updateProfile({
        avatarUrl,
        bio: bio.trim() || null,
        displayName: displayName.trim() || null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSaved(true);
      router.refresh();
    });
  };

  return (
    <div className="max-w-lg space-y-8">
      {/* 头像 */}
      <section>
        <h2 className="mb-3 bw-sep">{t('avatar')}</h2>
        <div className="flex items-center gap-4">
          <Avatar username={username} avatarUrl={avatarUrl} size={64} />
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) pickAvatar(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? t('uploading') : t('changeAvatar')}
            </button>
            {avatarUrl && (
              <button
                type="button"
                className="btn btn-ghost btn-sm text-base-content/60"
                onClick={() => {
                  setAvatarUrl(null);
                  setSaved(false);
                }}
              >
                {t('removeAvatar')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 昵称 */}
      <section>
        <h2 className="mb-3 bw-sep">{t('displayName')}</h2>
        <input
          value={displayName}
          maxLength={40}
          onChange={(e) => {
            setDisplayName(e.target.value);
            setSaved(false);
          }}
          placeholder={t('displayNamePlaceholder', { username })}
          className="w-full rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content outline-none transition focus:border-primary"
        />
        {/* 说清楚用户名不会跟着变 —— 否则用户会以为改昵称就等于改了自己的链接 */}
        <p className="mt-1 text-xs bw-muted">{t('displayNameHint', { username })}</p>
      </section>

      {/* 简介 */}
      <section>
        <h2 className="mb-3 bw-sep">{t('bio')}</h2>
        <textarea
          value={bio}
          maxLength={BIO_MAX}
          rows={4}
          onChange={(e) => {
            setBio(e.target.value);
            setSaved(false);
          }}
          placeholder={t('bioPlaceholder')}
          className="textarea textarea-bordered w-full text-sm leading-relaxed"
        />
        <p className="mt-1 text-right text-xs bw-muted tabular-nums">
          {bio.length} / {BIO_MAX}
        </p>
      </section>

      <div className="flex items-center gap-3">
        <button type="button" className="btn btn-primary btn-sm" disabled={isPending} onClick={save}>
          {isPending ? t('saving') : t('save')}
        </button>
        {saved && <span className="text-sm text-success">{t('saved')}</span>}
        {error && <span className="text-sm text-error">{error}</span>}
      </div>
    </div>
  );
}
