import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing';
import zh from '../messages/zh.json';
import zhTW from '../messages/zh-TW.json';
import en from '../messages/en.json';
import ru from '../messages/ru.json';
import fr from '../messages/fr.json';
import ja from '../messages/ja.json';
import ko from '../messages/ko.json';
import de from '../messages/de.json';
import es from '../messages/es.json';
import pt from '../messages/pt.json';
import it from '../messages/it.json';

const messages: Record<string, typeof zh> = {
  zh,
  'zh-TW': zhTW,
  en,
  ru,
  fr,
  ja,
  ko,
  de,
  es,
  pt,
  it,
};

export default getRequestConfig(async ({ requestLocale }) => {
  // `requestLocale` 通常对应路由里的 [locale] 段
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    messages: messages[locale] ?? zh,
  };
});
