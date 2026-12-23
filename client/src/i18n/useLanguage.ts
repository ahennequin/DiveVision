import { getLocales } from 'expo-localization';
import { useTranslation } from 'react-i18next';

import { getLanguage, type Language } from './languages';

/** The device's own locale (with its region) when it speaks this language, else the language's default. */
function dateLocaleFor(language: Language): string {
  const device = getLocales()[0];
  return device?.languageCode === language.code && device.languageTag
    ? device.languageTag
    : language.dateLocale;
}

/** The current language plus helpers that re-render on a language change. */
export function useLocale() {
  const { i18n } = useTranslation();
  const language = getLanguage(i18n.language);
  const dateLocale = dateLocaleFor(language);
  return {
    language,
    dateLocale,
    formatDateTime: (value: string | number | Date) => new Date(value).toLocaleString(dateLocale),
    /** "20 December" (with the year when it is not this one, or always with `withYear`); `day` is `YYYY-MM-DD`. */
    formatDay: (day: string, withYear = false) => {
      const [y, m, d] = day.split('-').map(Number);
      const sameYear = !withYear && y === new Date().getFullYear();
      return new Date(y, m - 1, d).toLocaleDateString(dateLocale, {
        day: 'numeric',
        month: 'long',
        ...(sameYear ? {} : { year: 'numeric' }),
      });
    },
  };
}
