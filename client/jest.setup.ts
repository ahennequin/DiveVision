// Placeholder public config so modules that read it at import time load in
// tests; nothing here ever reaches a real Supabase project or API.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.test';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
process.env.EXPO_PUBLIC_API_URL = 'https://api.test';

// The native image module is not available under Jest; report a 4:3 image.
jest
  .spyOn(require('react-native').Image, 'getSize')
  .mockImplementation((...args: unknown[]) => (args[1] as (w: number, h: number) => void)(400, 300));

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
import '@/i18n';
