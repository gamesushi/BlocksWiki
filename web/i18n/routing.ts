import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  // 支持的语言。Block / Channel / Wiki 为品牌术语，不在 UI 翻译。
  // 中文拆分为简体中文(zh, 默认)与繁體中文(zh-TW)。
  locales: ['zh', 'zh-TW', 'en', 'ru', 'fr', 'ja', 'ko', 'de', 'es', 'pt', 'it'],

  // 默认语言（简体中文界面）
  defaultLocale: 'zh',
});

export type Locale = (typeof routing.locales)[number];
