import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, Platform } from 'react-native';

import PhotoScreen from '@/app/(app)/photos/[id]';
import { setLanguage } from '@/i18n';
import { galleryOrder, neighboursOf } from '@/lib/photos';
import { SWIPE_DISTANCE, swipeDirection } from '@/lib/usePhotoNavigation';
import { usePhoto } from '@/lib/usePhoto';
import { useMyPhotos } from '@/lib/useMyPhotos';
import type { Photo } from '@/lib/photos';
import { makePhoto } from '@/test-utils/fakeSupabase';
import { mockRouter, mockSearchParams } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({ getApi: () => ({ deletePhoto: jest.fn() }) }));
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));
jest.mock('@/lib/usePhoto', () => ({ usePhoto: jest.fn() }));
jest.mock('@/lib/useMyPhotos', () => ({ useMyPhotos: jest.fn() }));
jest.mock('@/lib/photoEvents', () => ({ notifyPhotoDeleted: jest.fn() }));

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// Gallery order is newest first: photo 1 is the newest.
const photoAt = (n: number): Photo =>
  makePhoto({ id: idOf(n), created_at: `2026-10-${String(20 - n).padStart(2, '0')}T10:00:00Z` });
const gallery = [1, 2, 3].map(photoAt);

const loadMore = jest.fn();
const showGallery = (photos: Photo[], extra: Record<string, unknown> = {}) =>
  jest.mocked(useMyPhotos).mockReturnValue({
    photos,
    thumbnails: {},
    loading: false,
    error: null,
    hasMore: false,
    loadMore,
    refresh: jest.fn(),
    ...extra,
  });
const open = (n: number) => {
  mockSearchParams.id = idOf(n);
  jest.mocked(usePhoto).mockReturnValue({
    photo: photoAt(n),
    images: { original: 'https://signed.test/original', enhanced: null },
    loading: false,
    notFound: false,
    error: null,
  });
};
const dimensions = jest.spyOn(Dimensions, 'get');
const setWidth = (width: number) =>
  dimensions.mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });

beforeEach(() => {
  jest.clearAllMocks();
  showGallery(gallery);
  setWidth(390);
});
afterEach(() => dimensions.mockReset());

describe('gallery order', () => {
  it('is the gallery list order, with the neighbours of a Photo', () => {
    // Same day: the gallery orders by capture time then id; shuffled input must not matter.
    const shuffled = [gallery[2], gallery[0], gallery[1]];
    expect(galleryOrder(shuffled).map((p) => p.id)).toEqual(gallery.map((p) => p.id));
    expect(neighboursOf(shuffled, idOf(2))).toEqual({
      position: 2,
      total: 3,
      previousId: idOf(1),
      nextId: idOf(3),
    });
    expect(neighboursOf(shuffled, idOf(9))).toBeNull();
  });

  it('reads a swipe as previous or next only when long and mostly horizontal', () => {
    expect(swipeDirection(-SWIPE_DISTANCE, 5)).toBe('next');
    expect(swipeDirection(SWIPE_DISTANCE, -5)).toBe('previous');
    expect(swipeDirection(SWIPE_DISTANCE - 1, 0)).toBeNull();
    expect(swipeDirection(-SWIPE_DISTANCE, SWIPE_DISTANCE)).toBeNull();
  });
});

describe('arrows in the top bar', () => {
  it('show the position and move to the previous and next Photo', async () => {
    open(2);
    await render(<PhotoScreen />);
    expect(screen.getByText('2 / 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next photo' }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/photos/${idOf(3)}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Previous photo' }));
    expect(mockRouter.replace).toHaveBeenLastCalledWith(`/photos/${idOf(1)}`);
  });

  it('disable the previous arrow on the first Photo', async () => {
    open(1);
    await render(<PhotoScreen />);
    expect(screen.getByText('1 / 3')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Previous photo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous photo' }));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('disable the next arrow on the last Photo', async () => {
    open(3);
    await render(<PhotoScreen />);
    expect(screen.getByText('3 / 3')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous photo' })).toBeEnabled();
  });

  it('are in French too', async () => {
    await act(() => setLanguage('fr'));
    open(2);
    await render(<PhotoScreen />);
    expect(screen.getByRole('button', { name: 'Photo suivante' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Photo 2 sur 3')).toBeOnTheScreen();
    await act(() => setLanguage('en'));
  });

  it('keep loading the gallery until the position is complete', async () => {
    showGallery(gallery, { hasMore: true });
    open(2);
    await render(<PhotoScreen />);
    expect(loadMore).toHaveBeenCalled();
  });

  it('are absent for a Photo that is not in the gallery', async () => {
    showGallery([]);
    open(2);
    await render(<PhotoScreen />);
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
  });
});

describe('a Photo deleted while open', () => {
  it('leaves the not-found screen without arrows', async () => {
    open(2);
    const view = await render(<PhotoScreen />);
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeOnTheScreen();
    jest.mocked(usePhoto).mockReturnValue({
      photo: null,
      images: { original: null, enhanced: null },
      loading: false,
      notFound: true,
      error: null,
    });
    showGallery([gallery[0], gallery[2]]);
    await act(async () => view.rerender(<PhotoScreen />));
    expect(screen.getByText('This photo does not exist')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
    expect(screen.queryByText(/ \/ /)).toBeNull();
  });

  it('closes the gap when a neighbour is deleted', async () => {
    open(2);
    const view = await render(<PhotoScreen />);
    showGallery([gallery[0], gallery[1]]);
    await act(async () => view.rerender(<PhotoScreen />));
    expect(screen.getByText('2 / 2')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeDisabled();
  });
});

describe('swipe on phones', () => {
  const swipe = async (from: number, to: number, target = 'photo-swipe') => {
    const area = screen.getByTestId(target);
    await fireEvent(area, 'touchStart', { nativeEvent: { pageX: from, pageY: 300 } });
    expect(area.props.onMoveShouldSetResponder({ nativeEvent: { pageX: to, pageY: 300 } })).toBe(
      Math.abs(to - from) > 16,
    );
    await fireEvent(area, 'responderRelease', { nativeEvent: { pageX: to, pageY: 300 } });
  };

  it('moves to the next Photo on a swipe left and the previous on a swipe right', async () => {
    open(2);
    await render(<PhotoScreen />);
    await swipe(300, 100);
    expect(mockRouter.replace).toHaveBeenLastCalledWith(`/photos/${idOf(3)}`);
    await swipe(100, 300);
    expect(mockRouter.replace).toHaveBeenLastCalledWith(`/photos/${idOf(1)}`);
  });

  it('does nothing past the ends, or for a short swipe', async () => {
    open(1);
    await render(<PhotoScreen />);
    await swipe(100, 300);
    await swipe(100, 130);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('is not claimed by the comparison: a drag on it moves the divider, not the Photo', async () => {
    jest.mocked(usePhoto).mockReturnValue({
      photo: { ...photoAt(2), status: 'completed' },
      images: { original: 'https://signed.test/o', enhanced: 'https://signed.test/e' },
      loading: false,
      notFound: false,
      error: null,
    });
    mockSearchParams.id = idOf(2);
    await render(<PhotoScreen />);
    const comparison = screen.getByTestId('before-after');
    // The comparison takes every touch and refuses to give it up, so the screen never becomes
    // the responder (nor gets a release) however far the finger travels.
    expect(comparison.props.onStartShouldSetResponder()).toBe(true);
    expect(comparison.props.onResponderTerminationRequest()).toBe(false);
    await fireEvent(comparison, 'layout', { nativeEvent: { layout: { width: 400, height: 300 } } });
    await fireEvent(comparison, 'responderGrant', { nativeEvent: { locationX: 200 } });
    await fireEvent(comparison, 'responderMove', { nativeEvent: { locationX: 40, pageX: 40 } });
    expect(screen.getByTestId('before-clip').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ width: 40 })]),
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('is off on wide screens, which have arrows and keys', async () => {
    setWidth(1200);
    open(2);
    await render(<PhotoScreen />);
    expect(screen.getByTestId('photo-swipe').props.onResponderRelease).toBeUndefined();
  });
});

describe('arrow keys on the web', () => {
  type Handler = (event: Partial<KeyboardEvent>) => void;
  let handlers: Handler[];
  let replaced: { restore: () => void };

  beforeEach(() => {
    handlers = [];
    replaced = jest.replaceProperty(Platform, 'OS', 'web');
    (globalThis as { document?: unknown }).document = {
      addEventListener: (_: string, h: Handler) => handlers.push(h),
      removeEventListener: (_: string, h: Handler) => {
        handlers = handlers.filter((x) => x !== h);
      },
    };
  });
  afterEach(() => {
    replaced.restore();
    delete (globalThis as { document?: unknown }).document;
  });
  const press = (key: string, extra: Partial<KeyboardEvent> = {}) =>
    act(() => handlers.forEach((h) => h({ key, target: { tagName: 'DIV' } as HTMLElement, ...extra })));

  it('move to the previous and next Photo, and stop when the screen closes', async () => {
    open(2);
    const view = await render(<PhotoScreen />);
    await press('ArrowRight');
    expect(mockRouter.replace).toHaveBeenLastCalledWith(`/photos/${idOf(3)}`);
    await press('ArrowLeft');
    expect(mockRouter.replace).toHaveBeenLastCalledWith(`/photos/${idOf(1)}`);
    mockRouter.replace.mockClear();
    await press('ArrowRight', { shiftKey: true });
    await press('ArrowRight', { target: { tagName: 'INPUT' } as HTMLElement });
    await press('a');
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await view.unmount();
    expect(handlers).toHaveLength(0);
  });

  it('do nothing at the ends', async () => {
    open(3);
    await render(<PhotoScreen />);
    await press('ArrowRight');
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
