import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import Script from 'next/script';
import { SiteHeader } from '@/components/site-header';
import { PreviewSampleCounts } from '@/components/block-card';
import { localDiscussion } from '@/lib/jpkr-discussion';
import { routing } from '@/i18n/routing';
import { getPathname } from '@/i18n/navigation';
import '@/app/globals.css';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    metadataBase: new URL(SITE_URL),
    title: t('title'),
    description: t('description'),
    // hreflang：每个语言版本互链。布局层只掌握根路径，深层页面可在各自的
    // generateMetadata 里用 getPathname({href, locale}) 覆盖更精确的路径。
    alternates: {
      languages: Object.fromEntries(
        routing.locales.map((l) => [l, getPathname({ href: '/', locale: l })]),
      ),
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // zh 用 zh-CN，zh-TW 用 zh-TW，其余语言用 locale 本身作为 <html lang>。
  const htmlLangMap: Record<string, string> = { zh: 'zh-CN', 'zh-TW': 'zh-TW' };
  const htmlLang = htmlLangMap[locale] ?? locale;

  // 单次请求内统一 `now`，供 next-intl 的 relativeTime 使用：
  // 既消除 "ENVIRONMENT_FALLBACK" 警告，又因同一时间戳被序列化到客户端
  // 而避免服务端/客户端 hydration 不一致。
  const now = new Date();
  const preview = await localDiscussion();

  return (
    <html
      lang={htmlLang}
      // 防闪烁脚本会在水合前给 <html> 注入 data-theme（来自 localStorage），
      // 与首屏 HTML 不一致属预期，故仅对该根元素跳过 hydration 比对手动注入的主题。
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* 首屏前应用已保存的主题，避免换肤闪烁（FOUC）。
            ⚠️ 必须用 next/script 的 afterInteractive（不能用 beforeInteractive，
            也不能用裸 <script>）：本项目根布局即 [locale]/layout.tsx（next-intl
            结构下没有独立的 app/layout.tsx），任何以 JSX <script> 节点形式出现在
            这个嵌套布局渲染树里的脚本，都会在客户端水合阶段被 React 遇见并抛出
            "Encountered a script tag while rendering React component" 警告。
            afterInteractive 由 next/script 通过 effect 注入（渲染树里不出现裸
            <script> 元素），因此不会触发该警告。极轻微的闪烁由 afterInteractive
            的时机决定，如需彻底零闪烁可改造成真正的 app/layout.tsx 根布局。 */}
        <Script
          id="bw-theme"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('theme');if(t==='counter'||t==='counter-dark'||t==='arena'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();",
          }}
        />
        <NextIntlClientProvider now={now}>
          <SiteHeader />
          {preview ? <PreviewSampleCounts counts={preview.counts}>{children}</PreviewSampleCounts> : children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
