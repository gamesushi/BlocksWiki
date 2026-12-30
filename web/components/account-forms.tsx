'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { deleteMyAccount, updateEmail, updateProfile } from '@/app/actions/profile';
import { logout } from '@/app/actions/auth';

const inputCls =
  'w-full rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content outline-none transition focus:border-primary';

/** 修改邮箱：需当前密码；开了邮箱验证时改完要重新验证 */
export function EmailForm({
  initialEmail,
  confirmed,
}: {
  initialEmail: string;
  confirmed: boolean;
}) {
  const t = useTranslations('Account');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const submit = () => {
    setMsg(null);
    startTransition(async () => {
      const res = await updateEmail(password, email);
      if (!res.ok) {
        setMsg({ ok: false, text: res.error });
        return;
      }
      setPassword('');
      setMsg({ ok: true, text: res.confirmationRequired ? t('emailNeedsConfirm') : t('emailSaved') });
      router.refresh();
    });
  };

  return (
    <div className="space-y-2">
      {!confirmed && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-base-content/75">
          {t('emailUnconfirmed')}
        </p>
      )}
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
        className={inputCls}
      />
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder={t('currentPasswordToConfirm')}
        autoComplete="current-password"
        className={inputCls}
      />
      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={submit}
          disabled={isPending || !password || email === initialEmail}
          className="btn btn-outline btn-sm"
        >
          {isPending ? t('saving') : t('saveEmail')}
        </button>
        {msg && (
          <span className={`text-sm ${msg.ok ? 'text-success' : 'text-error'}`}>{msg.text}</span>
        )}
      </div>
    </div>
  );
}

/** 通知偏好：按类型开关。缺省视为开 —— 与后端 wantsNotification 的判定保持一致。 */
export function NotificationPrefsForm({
  types,
  initialPrefs,
}: {
  types: { key: string; label: string }[];
  initialPrefs: Record<string, boolean>;
}) {
  const t = useTranslations('Account');
  const [prefs, setPrefs] = useState(initialPrefs);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  const toggle = (key: string) => {
    const next = { ...prefs, [key]: prefs[key] === false };
    setPrefs(next);
    setSaved(false);
    startTransition(async () => {
      const res = await updateProfile({ notificationPrefs: next });
      if (res.ok) setSaved(true);
      else setPrefs(prefs); // 失败回滚
    });
  };

  return (
    <div className="space-y-1.5">
      {types.map(({ key, label }) => (
        <label key={key} className="flex items-center gap-2.5 text-sm text-base-content/80">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={prefs[key] !== false}
            disabled={isPending}
            onChange={() => toggle(key)}
          />
          {label}
        </label>
      ))}
      {saved && <p className="pt-1 text-xs text-success">{t('prefsSaved')}</p>}
    </div>
  );
}

/**
 * 注销账号。
 * 两道确认（密码 + 手打用户名）——不可逆的动作不该只隔一次点击。
 * 明确告诉用户内容会怎么处理，别让人以为「注销 = 我发的东西全消失」。
 */
export function DeleteAccountForm({ username }: { username: string }) {
  const t = useTranslations('Account');
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await deleteMyAccount(password, confirmName);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await logout();
    });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-error/40 px-3 py-1.5 text-xs text-error transition-colors hover:bg-error/10"
      >
        {t('deleteAccount')}
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-error/40 bg-error/5 p-4">
      <p className="text-sm text-base-content/80">{t('deleteWarning')}</p>
      <p className="text-xs text-base-content/60">{t('deleteContentNote')}</p>
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder={t('currentPasswordToConfirm')}
        autoComplete="current-password"
        className={inputCls}
      />
      <input
        value={confirmName}
        onChange={(e) => setConfirmName(e.target.value)}
        placeholder={t('typeUsernameToConfirm', { username })}
        className={inputCls}
      />
      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={submit}
          disabled={isPending || !password || confirmName !== username}
          className="rounded-full bg-error px-3 py-1.5 text-xs font-medium text-error-content disabled:opacity-40"
        >
          {isPending ? t('deleting') : t('deleteConfirm')}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-base-content/60 hover:text-base-content"
        >
          {t('cancel')}
        </button>
        {error && <span className="text-xs text-error">{error}</span>}
      </div>
    </div>
  );
}
