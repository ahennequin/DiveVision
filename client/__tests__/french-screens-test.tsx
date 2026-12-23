import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ApiError } from '@/api/client';
import SignedInLayout from '@/app/(app)/_layout';
import AccountScreen from '@/app/(app)/account';
import GalleryScreen from '@/app/(app)/index';
import PhotoScreen from '@/app/(app)/photos/[id]';
import SignInScreen from '@/app/sign-in';
import SignUpScreen from '@/app/sign-up';
import { setLanguage } from '@/i18n';
import en from '@/i18n/en';
import fr from '@/i18n/fr';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { usePhoto } from '@/lib/usePhoto';
import { makePhoto } from '@/test-utils/fakeSupabase';
import { mockSearchParams } from '@/test-utils/mockRouter';

/*
 * Every screen, rendered in French, must show none of the English interface text. The English
 * resources are the oracle: a label written as a literal (or built outside `t()`) stays English
 * and is caught here; an unknown key fails through the missing-key handler in `jest.setup.ts`.
 */

jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    ...require('@/test-utils/mockRouter').mockExpoRouter,
    Stack: Object.assign(({ children }: { children: unknown }) => children, {
      Screen: ({ options }: { options?: { title?: string; headerRight?: () => unknown } }) => (
        <>
          <Text>{options?.title}</Text>
          {options?.headerRight?.()}
        </>
      ),
    }),
  };
});
jest.mock('@/lib/api', () => ({
  getApi: () => ({ getQuota: () => Promise.reject(new Error('offline')) }),
}));
jest.mock('@/lib/auth', () => ({
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  useUserId: () => require('@/test-utils/fakeSupabase').USER_ID,
  useSession: () => ({ session: { user: { email: 'diver@example.com' } }, loading: false }),
}));
jest.mock('@/lib/useMyPhotos', () => ({ useMyPhotos: jest.fn() }));
jest.mock('@/lib/usePhoto', () => ({ usePhoto: jest.fn() }));
jest.mock('@/lib/imageSaver', () => ({
  imageSaver: {
    canDownload: true,
    canShare: true,
    download: jest.fn(),
    prepareShare: () => new Promise(() => {}),
  },
}));
jest.mock('@/lib/photoEvents', () => ({
  notifyPhotoDeleted: jest.fn(),
  onPhotoDeleted: () => () => {},
}));

function pairs(e: object, f: object): [string, string][] {
  return Object.entries(e).flatMap(([key, value]) => {
    const other = (f as Record<string, unknown>)[key];
    return typeof value === 'string' ? [[value, other as string]] : pairs(value, other as object);
  });
}

/** English text that French words differently, as matchers (`{{x}}` matches anything). */
const ENGLISH_ONLY = pairs(en, fr)
  .filter(([english, french]) => english !== french)
  .map(([english]) => {
    const escaped = english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\\\{\w+\\\}\\\}/g, '.*');
    return { english, re: new RegExp(`^${escaped}$`) };
  });

const TEXT_PROPS = ['accessibilityLabel', 'accessibilityHint', 'placeholder', 'title', 'aria-label'];

/** Every piece of text a User can see or hear on the current screen. */
function shownText(): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (node == null) return;
    if (typeof node === 'string') return void out.push(node);
    if (Array.isArray(node)) return node.forEach(walk);
    const { props = {}, children } = node as { props?: Record<string, unknown>; children?: unknown };
    for (const prop of TEXT_PROPS) if (typeof props[prop] === 'string') out.push(props[prop] as string);
    const value = props.accessibilityValue as { text?: unknown } | undefined;
    if (typeof value?.text === 'string') out.push(value.text);
    walk(children);
  };
  walk(screen.toJSON());
  return out;
}

function expectNoEnglish() {
  const text = shownText();
  expect(text.length).toBeGreaterThan(0);
  const english = text.filter((s) => ENGLISH_ONLY.some(({ re }) => re.test(s.trim())));
  expect(english).toEqual([]);
}

const photo = makePhoto();
const showPhoto = (overrides: Partial<ReturnType<typeof usePhoto>>) =>
  jest.mocked(usePhoto).mockReturnValue({
    photo,
    images: { original: 'https://signed.test/original', enhanced: null },
    loading: false,
    notFound: false,
    error: null,
    ...overrides,
  });
const showGallery = (overrides: Partial<ReturnType<typeof useMyPhotos>>) =>
  jest.mocked(useMyPhotos).mockReturnValue({
    photos: [],
    thumbnails: {},
    loading: false,
    error: null,
    hasMore: false,
    loadMore: jest.fn(),
    refresh: jest.fn(),
    ...overrides,
  });

beforeEach(async () => {
  await act(() => setLanguage('fr'));
  mockSearchParams.id = photo.id;
});

afterEach(async () => {
  await act(() => setLanguage('en'));
  localStorage.clear();
});

it('finds the English text it guards against', () => {
  expect(ENGLISH_ONLY.some(({ re }) => re.test('Sign in'))).toBe(true);
  expect(ENGLISH_ONLY.some(({ re }) => re.test('Language: English. Change language'))).toBe(true);
});

it('sign-in and sign-up, with the language list open', async () => {
  await render(<SignInScreen />);
  expectNoEnglish();
  await screen.rerender(<SignUpScreen />);
  expectNoEnglish();
  await fireEvent.press(screen.getByRole('button', { name: /^Langue/ }));
  expectNoEnglish();
});

it('the signed-in navigation', async () => {
  await render(<SignedInLayout />);
  expectNoEnglish();
});

it('gallery, empty and with photos in every status', async () => {
  showGallery({ error: new ApiError(500) });
  await render(<GalleryScreen />);
  expectNoEnglish();

  showGallery({ photos: [] });
  await screen.rerender(<GalleryScreen />);
  expectNoEnglish();

  showGallery({
    photos: (['pending', 'processing', 'completed', 'failed'] as const).map((status, i) =>
      makePhoto({ id: `cccccccc-0000-4000-8000-00000000000${i}`, status }),
    ),
    hasMore: true,
  });
  await screen.rerender(<GalleryScreen />);
  expectNoEnglish();
});

it.each(['pending', 'processing', 'failed'] as const)('photo, %s', async (status) => {
  showPhoto({ photo: { ...photo, status } });
  await render(<PhotoScreen />);
  expectNoEnglish();
});

it('photo, retrying', async () => {
  showPhoto({ photo: { ...photo, status: 'processing', retry_count: 1 } });
  await render(<PhotoScreen />);
  expectNoEnglish();
});

it.each(['unreadable_image', 'internal_error'] as const)('photo, failed (%s)', async (failure_reason) => {
  showPhoto({ photo: { ...photo, status: 'failed', failure_reason } });
  await render(<PhotoScreen />);
  expectNoEnglish();
});

it('photo, enhanced, with the before/after and the delete confirmation', async () => {
  showPhoto({
    photo: { ...photo, status: 'completed' },
    images: { original: 'https://signed.test/original', enhanced: 'https://signed.test/enhanced' },
  });
  await render(<PhotoScreen />);
  await fireEvent.press(screen.getByRole('button', { name: fr.photo.delete }));
  expectNoEnglish();
});

it('photo, not found', async () => {
  showPhoto({ photo: null, notFound: true });
  await render(<PhotoScreen />);
  expectNoEnglish();
});

it('account, with the delete confirmation and the language list open', async () => {
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByRole('button', { name: fr.account.delete }));
  await fireEvent.press(screen.getByRole('button', { name: /^Langue/ }));
  expectNoEnglish();
});
