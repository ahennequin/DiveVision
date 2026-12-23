// The chosen language is remembered on the device in localStorage (the browser's on web; on
// Android/iOS expo-sqlite installs the same API, see `installStorage.native.ts`).
const KEY = 'divevision.language';

function store(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // e.g. storage blocked by the browser
  }
}

export function readStoredLanguage(): string | null {
  try {
    return store()?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeStoredLanguage(code: string): void {
  try {
    store()?.setItem(KEY, code);
  } catch {
    // Remembering is best effort; the language still changes for this session.
  }
}
