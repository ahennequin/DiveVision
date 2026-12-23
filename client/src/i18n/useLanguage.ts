import { useTranslation } from 'react-i18next';

import { getLanguage } from './languages';

/** The current language plus helpers that re-render on a language change. */
export function useLocale() {
  const { i18n } = useTranslation();
  const language = getLanguage(i18n.language);
  return {
    language,
    formatDateTime: (value: string | number | Date) =>
      new Date(value).toLocaleString(language.dateLocale),
  };
}
