import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  getLanguage,
  isLanguageCode,
  type LanguageCode,
} from './languages';
import './installStorage';
import { readStoredLanguage, writeStoredLanguage } from './languageStore';

/** The remembered choice if any, else the device language when we offer it, else English. */
export function resolveInitialLanguage(): LanguageCode {
  const stored = readStoredLanguage();
  if (isLanguageCode(stored)) return stored;
  for (const locale of getLocales()) {
    if (isLanguageCode(locale.languageCode)) return locale.languageCode;
  }
  return DEFAULT_LANGUAGE;
}

const i18n = createInstance();

// Resources are bundled, so init is synchronous: the first render already has the right language.
void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(LANGUAGES.map((l) => [l.code, { translation: l.translation }])),
  lng: resolveInitialLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  initAsync: false,
  interpolation: { escapeValue: false },
});

/** Switch the whole interface now and remember the choice on this device. */
export async function setLanguage(code: LanguageCode): Promise<void> {
  writeStoredLanguage(code);
  await i18n.changeLanguage(code);
}

/** The `Intl` locale for dates and times in the current language. */
export function currentDateLocale(): string {
  return getLanguage(i18n.language).dateLocale;
}

export default i18n;
