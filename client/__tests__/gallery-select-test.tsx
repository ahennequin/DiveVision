import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import GalleryScreen from '@/app/(app)/index';
import { AppError } from '@/i18n/errors';
import type { Photo } from '@/lib/photos';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { USER_ID, fakeSupabase, makePhoto } from '@/test-utils/fakeSupabase';
import { mockHeaderShown, mockRouter } from '@/test-utils/mockRouter';

const mockSaver = {
  canDownload: true,
  canShare: false,
  canDownloadZip: true,
  download: jest.fn(),
  prepareShare: jest.fn(),
  downloadZip: jest.fn(),
};
let mockSupabase = fakeSupabase();

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({
  getApi: () => ({ getQuota: () => Promise.reject(new Error('offline')) }),
}));
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));
jest.mock('@/lib/useMyPhotos', () => ({ useMyPhotos: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockSupabase.client }));
// A getter: the mock factory runs before `mockSaver` is initialised.
jest.mock('@/lib/imageSaver', () => ({
  get imageSaver() {
    return mockSaver;
  },
}));

const id = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, '0')}`;
const done = (n: number, extra: Partial<Photo> = {}) =>
  makePhoto({
    id: id(n),
    status: 'completed',
    processed_path: `${USER_ID}/${id(n)}.jpg`,
    // One per minute, so each Enhanced Image has its own file name.
    created_at: `2020-03-14T10:0${n}:00Z`,
    captured_at: '2020-03-14T10:00:00',
    ...extra,
  });
const showPhotos = (list: Photo[]) =>
  jest.mocked(useMyPhotos).mockReturnValue({
    photos: list,
    thumbnails: {},
    loading: false,
    error: null,
    hasMore: false,
    loadMore: jest.fn(),
    refresh: jest.fn(),
  });
const tiles = () => screen.getAllByRole('button', { name: /^Photo from/ });
const download = (n: number) => screen.getByRole('button', { name: `Download ${n} photos (.zip)` });

beforeEach(() => {
  jest.clearAllMocks();
  mockSupabase = fakeSupabase();
  mockSaver.canDownloadZip = true;
  mockSaver.downloadZip.mockImplementation(async (images: { filename: string }[]) => ({
    saved: images.map((i) => i.filename),
    failed: [],
  }));
  showPhotos([done(1), done(2), done(3)]);
});

describe('select mode', () => {
  it('is hidden where the platform cannot build a zip (native)', async () => {
    mockSaver.canDownloadZip = false;
    await render(<GalleryScreen />);
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  });

  it('is not offered while no photo is completed', async () => {
    showPhotos([makePhoto({ id: id(1), status: 'processing' })]);
    await render(<GalleryScreen />);
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  });

  it('shows the count, Cancel and a disabled Download until a tile is ticked', async () => {
    await render(<GalleryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    const bar = screen.getByTestId('selection-bar');
    expect(bar).toBeOnTheScreen();
    expect(screen.getByText('0 photos selected')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Download photos (.zip)' })).toBeDisabled();
    tiles().forEach((tile) => expect(tile).not.toBeSelected());
  });

  it('ticks and unticks tiles, counting them, instead of opening the photo', async () => {
    await render(<GalleryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    await fireEvent.press(tiles()[0]);
    await fireEvent.press(tiles()[1]);
    expect(tiles()[0]).toBeSelected();
    expect(screen.getByText('2 photos selected')).toBeOnTheScreen();
    expect(download(2)).toBeEnabled();
    await fireEvent.press(tiles()[0]);
    expect(tiles()[0]).not.toBeSelected();
    expect(screen.getByText('1 photo selected')).toBeOnTheScreen();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('cannot select a photo that is not completed', async () => {
    const sameDay = { captured_at: '2020-03-14T10:00:00' };
    showPhotos([
      done(1),
      makePhoto({ id: id(2), status: 'processing', ...sameDay }),
      makePhoto({ id: id(3), status: 'failed', ...sameDay }),
    ]);
    await render(<GalleryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    await fireEvent.press(tiles()[1]);
    await fireEvent.press(tiles()[2]);
    expect(screen.getByText('0 photos selected')).toBeOnTheScreen();
    await fireEvent.press(tiles()[0]);
    expect(screen.getByText('1 photo selected')).toBeOnTheScreen();
  });

  it('"Select day" ticks every completed photo of the day, and unticks them on a second press', async () => {
    showPhotos([done(1), done(2), done(3, { captured_at: '2020-03-13T10:00:00' })]);
    await render(<GalleryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    const [first] = screen.getAllByRole('button', { name: 'Select day' });
    await fireEvent.press(first);
    expect(screen.getByText('2 photos selected')).toBeOnTheScreen();
    await fireEvent.press(first);
    expect(screen.getByText('0 photos selected')).toBeOnTheScreen();
  });

  it('Cancel leaves select mode and forgets the selection', async () => {
    await render(<GalleryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    await fireEvent.press(tiles()[0]);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('selection-bar')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByText('0 photos selected')).toBeOnTheScreen();
  });

  it('replaces the app bar while selecting and brings it back on Cancel', async () => {
    await render(<GalleryScreen />);
    expect(mockHeaderShown()).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    expect(mockHeaderShown()).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockHeaderShown()).toBe(true);
  });
});

describe('Download', () => {
  const startAndTick = async (count: number) => {
    await fireEvent.press(screen.getByRole('button', { name: 'Select' }));
    for (let i = 0; i < count; i += 1) await fireEvent.press(tiles()[i]);
  };

  it('zips the Enhanced Image of each selected photo, named after it', async () => {
    await render(<GalleryScreen />);
    await startAndTick(2);
    await fireEvent.press(download(2));
    await waitFor(() => expect(mockSaver.downloadZip).toHaveBeenCalledTimes(1));
    const [images, zipName] = mockSaver.downloadZip.mock.calls[0];
    // Newest first in the list: photos 1 and 2 were ticked.
    expect(images).toEqual([
      { url: `https://signed.test/processedimages/${USER_ID}/${id(1)}.jpg`, filename: 'divevision-2020-03-14-1001-enhanced.jpg' },
      { url: `https://signed.test/processedimages/${USER_ID}/${id(2)}.jpg`, filename: 'divevision-2020-03-14-1002-enhanced.jpg' },
    ]);
    expect(zipName).toMatch(/^divevision-photos-\d{4}-\d{2}-\d{2}\.zip$/);
    // Only the Enhanced bucket is signed for it.
    expect(mockSupabase.signed.every((s) => s.bucket === 'processedimages')).toBe(true);
    await waitFor(() => expect(screen.queryByTestId('selection-bar')).toBeNull());
  });

  it('reports a photo that could not be fetched, having zipped the rest', async () => {
    mockSaver.downloadZip.mockResolvedValue({
      saved: ['divevision-2020-03-14-1001-enhanced.jpg'],
      failed: ['divevision-2020-03-14-1002-enhanced.jpg'],
    });
    await render(<GalleryScreen />);
    await startAndTick(2);
    await fireEvent.press(download(2));
    expect(await screen.findByText('1 photo could not be fetched and is not in the zip.')).toBeOnTheScreen();
    expect(screen.queryByTestId('selection-bar')).toBeNull();
  });

  it('counts a photo whose image could not be signed as not fetched', async () => {
    showPhotos([done(1), done(2, { processed_path: null })]);
    await render(<GalleryScreen />);
    await startAndTick(2);
    await fireEvent.press(download(2));
    expect(await screen.findByText('1 photo could not be fetched and is not in the zip.')).toBeOnTheScreen();
    expect(mockSaver.downloadZip.mock.calls[0][0]).toHaveLength(1);
  });

  it('keeps the selection and shows an error when no image could be fetched', async () => {
    mockSaver.downloadZip.mockRejectedValue(new AppError('errors.image.fetchFailed'));
    await render(<GalleryScreen />);
    await startAndTick(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Download 1 photo (.zip)' }));
    expect(
      await screen.findByText('Could not get the image. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('selection-bar')).toBeOnTheScreen();
    expect(screen.getByText('1 photo selected')).toBeOnTheScreen();
  });

  it('drops the error when select mode is cancelled', async () => {
    mockSaver.downloadZip.mockRejectedValue(new AppError('errors.image.fetchFailed'));
    await render(<GalleryScreen />);
    await startAndTick(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Download 1 photo (.zip)' }));
    const message = 'Could not get the image. Check your connection and try again.';
    expect(await screen.findByText(message)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(message)).toBeNull();
  });
});
