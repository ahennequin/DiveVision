// Placeholder public config so modules that read it at import time load in
// tests; nothing here ever reaches a real Supabase project or API.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.test';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
process.env.EXPO_PUBLIC_API_URL = 'https://api.test';

// The native image module is not available under Jest; report a 4:3 image.
jest
  .spyOn(require('react-native').Image, 'getSize')
  .mockImplementation((...args: unknown[]) => (args[1] as (w: number, h: number) => void)(400, 300));

// Tests run without motion: the reveal and the shimmer are still. Tests of the motion override this.
jest
  .spyOn(require('react-native').AccessibilityInfo, 'isReduceMotionEnabled')
  .mockResolvedValue(true);

// Jest's node environment has no (usable) localStorage; the language is remembered in this one.
const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, String(value)),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
  },
});

// Screens render in the default (English) interface; i18n tests override what they need.
jest.mock('expo-sqlite/localStorage/install', () => ({}));
const i18n = (require('@/i18n') as typeof import('@/i18n')).default;

// A `t()` call for a key that no resource defines (a typo, a dynamic `status.${status}` with a new
// value) fails whichever test renders it. Lookups that pass their own `defaultValue` are intended.
i18n.options.saveMissing = true;
i18n.options.missingKeyHandler = (_lngs, _ns, key, _fallback, _update, options) => {
  if ((options as { defaultValue?: unknown } | undefined)?.defaultValue === undefined) {
    throw new Error(`Missing translation key: ${key}`);
  }
};

// Safe-area insets are zero under Jest (no native module).
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

// The fonts load through the native font module; tests render with the system font.
jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  useFonts: () => [true, null],
}));

// The SDK starts a clean-up timer when it is imported (for tracing, which is off here); it would
// keep the Jest worker alive.
jest.mock('@sentry/react-native/dist/js/utils/AsyncExpiringMap', () => ({
  AsyncExpiringMap: class {
    set() {}
    get() {}
    has() {
      return false;
    }
    delete() {}
    clear() {}
  },
}));
