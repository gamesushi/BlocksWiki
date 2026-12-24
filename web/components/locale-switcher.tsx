'use client';

import { useState, useRef, useEffect } from 'react';
import { useLocale } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

const LABELS: Record<Locale, string> = {
  zh: '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
  ru: 'Русский',
  fr: 'Français',
  ja: '日本語',
  ko: '한국어',
  de: 'Deutsch',
  es: 'Español',
  pt: 'Português',
  it: 'Italiano',
};

// 触发按钮上显示的短代码，方便用户随时知道当前语言、并能切回
const SHORT: Record<Locale, string> = {
  zh: '简',
  'zh-TW': '繁',
  en: 'EN',
  ru: 'RU',
  fr: 'FR',
  ja: 'JA',
  ko: 'KO',
  de: 'DE',
  es: 'ES',
  pt: 'PT',
  it: 'IT',
};

export function LocaleSwitcher() {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  function switchTo(next: Locale) {
    if (next === locale) return;
    // next-intl 的 usePathname 返回不含 locale 前缀的路径，
    // replace 时带上 { locale } 即可在同路径切换语言。
    router.replace(pathname, { locale: next });
    setOpen(false);
  }

  // 点击外部 / 按 Esc 关闭
  useEffect(() => {
    function onPointer(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn btn-ghost btn-sm gap-1.5 px-2"
        aria-label="切换语言"
        aria-haspopup="true"
        aria-expanded={open}
      >
        {/* “文A” 通用语言切换图标：文=中文字形，A=拉丁字母，无论在哪种语言下都能一眼认出 */}
        <span className="flex h-5 w-5 items-center justify-center rounded border border-base-300 text-[11px] font-bold leading-none tracking-tighter">
          <span>文</span>
          <span>A</span>
        </span>
        <span className="hidden text-xs sm:inline">{SHORT[locale]}</span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 16 16"
          fill="currentColor"
          className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 011.06 0L8 8.94l2.72-2.72a.75.75 0 111.06 1.06l-3.25 3.25a.75.75 0 01-1.06 0L4.22 7.28a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
      </button>

      {open && (
        <ul className="absolute right-0 z-[9999] mt-1 max-h-80 w-52 overflow-auto rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
          {routing.locales.map((loc) => (
            <li key={loc}>
              <button
                type="button"
                onClick={() => switchTo(loc)}
                className={`flex w-full items-center justify-between gap-3 rounded px-3 py-1.5 text-left text-sm hover:bg-base-200 ${
                  loc === locale ? 'font-medium text-primary' : 'text-base-content'
                }`}
              >
                <span>{LABELS[loc]}</span>
                {loc === locale && (
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0">
                    <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
