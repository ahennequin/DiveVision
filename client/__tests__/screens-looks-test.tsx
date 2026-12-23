import { screen } from '@testing-library/react-native';

import AccountScreen from '@/app/(app)/account';
import GalleryScreen from '@/app/(app)/index';
import PhotoScreen from '@/app/(app)/photos/[id]';
import SignInScreen from '@/app/sign-in';
import SignUpScreen from '@/app/sign-up';
import { usePhoto } from '@/lib/usePhoto';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { colorsOf, flat, renderIn, SCHEMES } from '@/test-utils/renderThemed';
import { makePhoto } from '@/test-utils/fakeSupabase';
import { mockSearchParams } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({
  getApi: () => ({ getQuota: () => Promise.reject(new Error('offline')) }),
}));
jest.mock('@/lib/auth', () => ({
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  useSession: () => ({ session: { user: { email: 'diver@example.com' } }, loading: false }),
  useUserId: () => require('@/test-utils/fakeSupabase').USER_ID,
}));
jest.mock('@/lib/useMyPhotos', () => ({ useMyPhotos: jest.fn() }));
jest.mock('@/lib/usePhoto', () => ({ usePhoto: jest.fn() }));

const photo = makePhoto({ status: 'completed' });

beforeEach(() => {
  mockSearchParams.id = photo.id;
  jest.mocked(useMyPhotos).mockReturnValue({
    photos: [photo, makePhoto({ id: 'cccccccc-0000-4000-8000-000000000009', status: 'failed' })],
    thumbnails: {},
    loading: false,
    error: null,
    hasMore: false,
    loadMore: jest.fn(),
    refresh: jest.fn(),
  });
  jest.mocked(usePhoto).mockReturnValue({
    photo,
    images: { original: 'https://signed.test/o', enhanced: 'https://signed.test/e' },
    loading: false,
    notFound: false,
    error: null,
  });
});

// The four screens render in either look, drawn from that look's colours.
describe.each(SCHEMES)('screens in the %s look', (scheme) => {
  const c = colorsOf(scheme);

  it('sign-in', async () => {
    await renderIn(scheme, <SignInScreen />);
    expect(flat(screen.getByRole('button', { name: 'Sign in' }).props.style).backgroundColor).toBe(c.primary);
    expect(flat(screen.getByRole('button', { name: 'New here? Create an account' }).props.style).backgroundColor).toBe(c.alt);
    expect(flat(screen.getByText('Enhance your underwater photos.').props.style).color).toBe(c.text2);
    expect(screen.getByText('Beta')).toBeOnTheScreen();
    expect(screen.getByText('A project by Alexandre Hennequin')).toBeOnTheScreen();
  });

  it('sign-up', async () => {
    await renderIn(scheme, <SignUpScreen />);
    expect(flat(screen.getByRole('button', { name: 'Have an account? Sign in' }).props.style).backgroundColor).toBe(c.alt);
    expect(screen.getByRole('checkbox')).toBeOnTheScreen();
  });

  it('gallery', async () => {
    await renderIn(scheme, <GalleryScreen />);
    expect(flat(screen.getByRole('button', { name: 'Upload' }).props.style).backgroundColor).toBe(c.primary);
    expect(flat(screen.getByText('Failed').parent?.props.style).backgroundColor).toBe(c.badgeFailedBg);
    // An enhanced tile carries no badge; its label still says so.
    expect(screen.getByRole('button', { name: /, Enhanced$/ })).toBeOnTheScreen();
    expect(screen.queryByText('Enhanced')).toBeNull();
  });

  it('photo, with the photo on the dark well', async () => {
    await renderIn(scheme, <PhotoScreen />);
    expect(flat(screen.getByTestId('before-after').props.style).backgroundColor).toBe(c.well);
    expect(c.well).toBe(colorsOf('dark').well);
  });

  it('photo while it is being enhanced, on the dark well', async () => {
    jest.mocked(usePhoto).mockReturnValue({
      photo: { ...photo, status: 'processing' },
      images: { original: 'https://signed.test/o', enhanced: null },
      loading: false,
      notFound: false,
      error: null,
    });
    await renderIn(scheme, <PhotoScreen />);
    expect(flat(screen.getByTestId('original-image').parent?.props.style).backgroundColor).toBe(c.well);
  });

  it('account', async () => {
    await renderIn(scheme, <AccountScreen />);
    expect(screen.getByText('diver@example.com')).toBeOnTheScreen();
    // The email sits in a row of a grouped card: the card, a few levels up, is the surface.
    let node = screen.getByText('diver@example.com').parent;
    while (node && !flat(node.props.style)?.backgroundColor) node = node.parent;
    expect(flat(node?.props.style).backgroundColor).toBe(c.surface);
  });
});
