import { act, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import GalleryScreen from '@/app/(app)/index';
import { mockFocus, mockRouter } from '@/test-utils/mockRouter';

const mockApi = { uploadPhoto: jest.fn(), getQuota: jest.fn() };

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({ getApi: () => mockApi }));
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));
jest.mock('@/lib/useMyPhotos', () => ({
  useMyPhotos: () => ({
    photos: [require('@/test-utils/fakeSupabase').makePhoto({ status: 'completed' })],
    thumbnails: {},
    loading: false,
    error: null,
    hasMore: false,
    loadMore: jest.fn(),
    refresh: jest.fn(),
  }),
}));

const quota = (uploads_today: number) => ({
  photos_stored: 3,
  photos_limit: 50,
  uploads_today,
  uploads_limit: 10,
  resets_at: '2026-12-24T00:00:00Z',
});

/** A bare window that the gallery listens on, as a browser's would be. */
const fakeWindow = new EventTarget();
const dragEvent = (type: string, files: File[], types: string[] = ['Files']) =>
  Object.assign(new Event(type, { cancelable: true }), {
    dataTransfer: { types, files },
  });
const file = (name: string, type = 'image/jpeg') => new File(['x'], name, { type });

beforeEach(() => {
  jest.clearAllMocks();
  mockFocus.focused = true;
  mockApi.getQuota.mockResolvedValue(quota(2));
  jest.replaceProperty(Platform, 'OS', 'web');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
});

afterEach(() => {
  jest.restoreAllMocks();
  Reflect.deleteProperty(globalThis, 'window');
});

it('shows the drop zone while photos are dragged over the gallery', async () => {
  await render(<GalleryScreen />);
  await act(async () => void fakeWindow.dispatchEvent(dragEvent('dragenter', [])));
  expect(screen.getByText('Drop your photos to enhance them')).toBeOnTheScreen();
  expect(screen.getByText('JPEG or PNG, up to 25 MB each')).toBeOnTheScreen();

  await act(async () => void fakeWindow.dispatchEvent(dragEvent('dragleave', [])));
  expect(screen.queryByTestId('drop-zone')).toBeNull();
});

it('ignores drags that carry no file', async () => {
  await render(<GalleryScreen />);
  await act(async () => void fakeWindow.dispatchEvent(dragEvent('dragenter', [], ['text/plain'])));
  expect(screen.queryByTestId('drop-zone')).toBeNull();
});

it('uploads dropped photos one by one and skips a file of the wrong format', async () => {
  mockApi.uploadPhoto.mockResolvedValue({ id: 'new', status: 'pending' });
  await render(<GalleryScreen />);
  const dropped = [file('a.jpg'), file('notes.gif', 'image/gif'), file('c.png', 'image/png')];
  await act(async () => void fakeWindow.dispatchEvent(dragEvent('dragenter', dropped)));
  const drop = dragEvent('drop', dropped);
  await act(async () => void fakeWindow.dispatchEvent(drop));

  expect(drop.defaultPrevented).toBe(true);
  expect(screen.queryByTestId('drop-zone')).toBeNull();
  expect(mockApi.uploadPhoto.mock.calls.map((call) => call[1])).toEqual(['a.jpg', 'c.png']);
  expect(await screen.findByText('Only JPEG and PNG photos are supported.')).toBeOnTheScreen();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('takes no drop while a limit is reached', async () => {
  mockApi.getQuota.mockResolvedValue(quota(10));
  await render(<GalleryScreen />);
  expect(await screen.findByText('Daily upload limit reached')).toBeOnTheScreen();
  await act(async () => void fakeWindow.dispatchEvent(dragEvent('dragenter', [file('a.jpg')])));
  expect(screen.queryByTestId('drop-zone')).toBeNull();
  const drop = dragEvent('drop', [file('a.jpg')]);
  await act(async () => void fakeWindow.dispatchEvent(drop));
  expect(mockApi.uploadPhoto).not.toHaveBeenCalled();
  // The browser must not open the photo in place of the app.
  expect(drop.defaultPrevented).toBe(true);
});

it('uploads nothing dropped on a screen opened over the gallery', async () => {
  mockFocus.focused = false;
  await render(<GalleryScreen />);
  await act(async () => void fakeWindow.dispatchEvent(dragEvent('dragenter', [file('a.jpg')])));
  expect(screen.queryByTestId('drop-zone')).toBeNull();
  const drop = dragEvent('drop', [file('a.jpg')]);
  await act(async () => void fakeWindow.dispatchEvent(drop));
  expect(mockApi.uploadPhoto).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('ignores photos dropped while a batch is uploading, without leaving the app', async () => {
  const sends: ((value: unknown) => void)[] = [];
  mockApi.uploadPhoto.mockImplementation(() => new Promise((resolve) => sends.push(resolve)));
  await render(<GalleryScreen />);
  await act(async () => void fakeWindow.dispatchEvent(dragEvent('drop', [file('a.jpg'), file('b.jpg')])));
  expect(await screen.findByText('Uploading 1 of 2')).toBeOnTheScreen();

  const late = dragEvent('drop', [file('late.jpg')]);
  await act(async () => void fakeWindow.dispatchEvent(late));
  expect(late.defaultPrevented).toBe(true);

  await act(async () => sends[0]({ id: 'new-1', status: 'pending' }));
  await act(async () => sends[1]({ id: 'new-2', status: 'pending' }));
  expect(mockApi.uploadPhoto.mock.calls.map((call) => call[1])).toEqual(['a.jpg', 'b.jpg']);
});
