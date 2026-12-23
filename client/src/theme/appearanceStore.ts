// The Auto / Light / Dark choice is remembered on the device in localStorage, the same way the
// language is (`src/i18n/languageStore.ts`): the browser's on web, expo-sqlite's on Android/iOS.
import '@/i18n/installStorage';

export const APPEARANCES = ['auto', 'light', 'dark'] as const;
export type Appearance = (typeof APPEARANCES)[number];

const KEY = 'divevision.appearance';

export function isAppearance(value: unknown): value is Appearance {
  return APPEARANCES.some((appearance) => appearance === value);
}

function store(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // e.g. storage blocked by the browser
  }
}

/** The remembered choice; "auto" (follow the device) when there is none or it is unreadable. */
export function readStoredAppearance(): Appearance {
  try {
    const value = store()?.getItem(KEY);
    return isAppearance(value) ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export function writeStoredAppearance(appearance: Appearance): void {
  try {
    store()?.setItem(KEY, appearance);
  } catch {
    // Remembering is best effort; the look still changes for this session.
  }
}
