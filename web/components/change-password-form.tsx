'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { changePassword, type PasswordActionState } from '@/app/actions/auth';

/** 设置页里的修改密码表单。旧密码由后端校验，改完 Strapi 会换发令牌并由 action 落地。 */
export function ChangePasswordForm() {
  const t = useTranslations('Form');
  const [state, action, pending] = useActionState<PasswordActionState, FormData>(
    changePassword,
    null
  );

  const inputCls =
    'w-full rounded-lg border border-base-300 bg-base-100 px-3 py-2 text-sm text-base-content outline-none transition focus:border-primary';

  return (
    <form action={action} className="space-y-2">
      <input
        name="currentPassword"
        type="password"
        placeholder={t('currentPassword')}
        autoComplete="current-password"
        className={inputCls}
      />
      <input
        name="password"
        type="password"
        placeholder={t('newPassword')}
        autoComplete="new-password"
        className={inputCls}
      />
      <input
        name="passwordConfirmation"
        type="password"
        placeholder={t('confirmPassword')}
        autoComplete="new-password"
        className={inputCls}
      />
      <div className="flex items-center gap-3 pt-1">
        <button type="submit" disabled={pending} className="btn btn-outline btn-sm">
          {pending ? t('saving') : t('changePassword')}
        </button>
        {state?.ok && <span className="text-sm text-success">{t('passwordChanged')}</span>}
        {state?.error && <span className="text-sm text-error">{state.error}</span>}
      </div>
    </form>
  );
}
