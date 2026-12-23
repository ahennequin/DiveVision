import en from './en';
import fr from './fr';

/**
 * The interface languages. Adding one is one entry here plus its resource file
 * (a copy of `en.ts`) and its legal texts (a copy of `src/legal/en.ts`, listed in
 * `src/legal/index.ts`); the pickers, the device-language match and the tests pick it up.
 */
export const LANGUAGES = [
  { code: 'en', flag: '🇬🇧', name: 'English', dateLocale: 'en-GB', translation: en },
  { code: 'fr', flag: '🇫🇷', name: 'Français', dateLocale: 'fr-FR', translation: fr },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export type Language = (typeof LANGUAGES)[number];

/** English is the fallback for every device language we do not offer. */
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function isLanguageCode(value: unknown): value is LanguageCode {
  return LANGUAGES.some((language) => language.code === value);
}

export function getLanguage(code: string): Language {
  return LANGUAGES.find((language) => language.code === code) ?? LANGUAGES[0];
}
