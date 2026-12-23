import { act, fireEvent, render, screen } from '@testing-library/react-native';

import GalleryScreen from '@/app/(app)/index';
import { ApiError } from '@/api/client';
import { notifyPhotoDeleted } from '@/lib/photoEvents';
import { PickPhotoError, pickPhoto } from '@/lib/pickPhoto';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { USER_ID, makePhoto } from '@/test-utils/fakeSupabase';
import { mockRouter } from '@/test-utils/mockRouter';

const mockApi = {
  uploadPhoto: jest.fn(),
  deletePhoto: jest.fn(),
  deleteAccount: jest.fn(),
  getQuota: jest.fn(),
};

const quota = (over: Partial<Record<string, number | string>> = {}) => ({
  photos_stored: 3,
  photos_limit: 50,
  uploads_today: 2,
  uploads_limit: 10,
  resets_at: '2026-12-24T00:00:00Z',
  ...over,
});

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({ getApi: () => mockApi }));
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));
jest.mock('@/lib/useMyPhotos', () => ({ useMyPhotos: jest.fn() }));
jest.mock('@/lib/pickPhoto', () => ({
  ...jest.requireActual('@/lib/pickPhoto'),
  pickPhoto: jest.fn(),
}));

const photos = [
  makePhoto({ id: 'cccccccc-0000-4000-8000-000000000001', status: 'completed' }),
  makePhoto({ id: 'cccccccc-0000-4000-8000-000000000002', status: 'processing' }),
];

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.getQuota.mockResolvedValue(quota());
  jest.mocked(useMyPhotos).mockReturnValue({
    photos,
    thumbnails: {},
    loading: false,
    error: null,
    hasMore: false,
    loadMore: jest.fn(),
    refresh: jest.fn(),
  });
});

it("lists the User's photos with their status", async () => {
  await render(<GalleryScreen />);
  expect(useMyPhotos).toHaveBeenCalledWith(USER_ID);
  expect(screen.getByText('Enhanced')).toBeOnTheScreen();
  expect(screen.getByText('Enhancing…')).toBeOnTheScreen();
});

it('opens a photo', async () => {
  await render(<GalleryScreen />);
  await fireEvent.press(screen.getByText('Enhanced'));
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/photos/[id]',
    params: { id: photos[0].id },
  });
});

it('uploads a picked photo through the API and opens it', async () => {
  const file = new Blob(['x'], { type: 'image/jpeg' });
  jest.mocked(pickPhoto).mockResolvedValueOnce({ file, name: 'reef.jpg' });
  mockApi.uploadPhoto.mockResolvedValueOnce({ id: 'new-id', status: 'pending' });

  await render(<GalleryScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Upload a photo' }));

  expect(mockApi.uploadPhoto).toHaveBeenCalledWith(file, 'reef.jpg');
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/photos/[id]',
    params: { id: 'new-id' },
  });
});

it('explains a rejected photo', async () => {
  jest.mocked(pickPhoto).mockRejectedValueOnce(
    new PickPhotoError('errors.pick.unsupportedFormat'),
  );
  await render(<GalleryScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Upload a photo' }));
  expect(await screen.findByText('Only JPEG and PNG photos are supported.')).toBeOnTheScreen();
  expect(mockApi.uploadPhoto).not.toHaveBeenCalled();
});

it('invites a first upload when empty', async () => {
  jest.mocked(useMyPhotos).mockReturnValue({ ...jest.mocked(useMyPhotos)(USER_ID), photos: [] });
  await render(<GalleryScreen />);
  expect(screen.getByText(/No photos yet/)).toBeOnTheScreen();
});

describe('upload limits', () => {
  const uploadButton = () => screen.getByRole('button', { name: 'Upload a photo' });
  const pick = () => {
    const file = new Blob(['x'], { type: 'image/jpeg' });
    jest.mocked(pickPhoto).mockResolvedValueOnce({ file, name: 'reef.jpg' });
  };

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows nothing below 80 % of either limit', async () => {
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 39, uploads_today: 7 }));
    await render(<GalleryScreen />);
    expect(await screen.findByRole('button', { name: 'Upload a photo' })).toBeEnabled();
    expect(screen.queryByText(/You have (stored|uploaded)/)).toBeNull();
  });

  it('warns from 80 % of the stored-photos limit', async () => {
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 40 }));
    await render(<GalleryScreen />);
    expect(await screen.findByText('You have stored 40 of 50 photos.')).toBeOnTheScreen();
    expect(uploadButton()).toBeEnabled();
  });

  it('warns from 80 % of the daily limit', async () => {
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 8 }));
    await render(<GalleryScreen />);
    expect(await screen.findByText('You have uploaded 8 of 10 photos today.')).toBeOnTheScreen();
  });

  it('is quiet when the usage route fails, and uploads still work', async () => {
    mockApi.getQuota.mockRejectedValue(new ApiError(502));
    pick();
    mockApi.uploadPhoto.mockResolvedValueOnce({ id: 'new-id', status: 'pending' });
    await render(<GalleryScreen />);
    await act(async () => {});
    expect(screen.queryByText(/You have (stored|uploaded)/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await fireEvent.press(uploadButton());
    expect(mockApi.uploadPhoto).toHaveBeenCalled();
  });

  it('explains a refused upload at the photo limit and disables Upload', async () => {
    pick();
    mockApi.uploadPhoto.mockRejectedValueOnce(new ApiError(429, 'photo_limit_reached'));
    // The usage read that follows the refusal agrees with it.
    mockApi.getQuota.mockResolvedValueOnce(quota()).mockResolvedValue(quota({ photos_stored: 50 }));
    await render(<GalleryScreen />);
    await fireEvent.press(uploadButton());
    expect(await screen.findByText('Photo limit reached')).toBeOnTheScreen();
    expect(screen.getByText('Delete a photo to upload another.')).toBeOnTheScreen();
    expect(screen.queryByText(/Something went wrong|reached a limit/)).toBeNull();
    expect(uploadButton()).toBeDisabled();
  });

  it('reopens Upload after a deletion lifts the photo limit', async () => {
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 50 }));
    await render(<GalleryScreen />);
    expect(await screen.findByText('Photo limit reached')).toBeOnTheScreen();
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 49 }));
    await act(async () => notifyPhotoDeleted('whatever'));
    expect(screen.queryByText('Photo limit reached')).toBeNull();
    expect(uploadButton()).toBeEnabled();
    // 49 of 50 is also close enough to warn.
    expect(screen.getByText('You have stored 49 of 50 photos.')).toBeOnTheScreen();
  });

  it('explains a refused upload at the daily limit with the reopening time, until then', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-23T23:00:00Z'), doNotFake: ['nextTick'] });
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 10 }));
    pick();
    // The usage says the limit is reached, so Upload is already disabled; a refusal that races
    // ahead of it carries the same code.
    mockApi.getQuota.mockResolvedValueOnce(quota());
    mockApi.uploadPhoto.mockRejectedValueOnce(
      new ApiError(429, 'daily_upload_limit_reached', 3600),
    );
    await render(<GalleryScreen />);
    await act(async () => {});
    await fireEvent.press(uploadButton());
    expect(await screen.findByText('Daily upload limit reached')).toBeOnTheScreen();
    expect(screen.getByText(/Uploads reopen at/)).toBeOnTheScreen();
    expect(uploadButton()).toBeDisabled();

    // Midnight UTC passes; the counts reset.
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 0 }));
    await act(async () => {
      jest.advanceTimersByTime(3600 * 1000 + 1);
    });
    expect(screen.queryByText('Daily upload limit reached')).toBeNull();
    expect(uploadButton()).toBeEnabled();
  });

  it('takes the reopening time of the daily limit from the usage as well', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-23T22:00:00Z'), doNotFake: ['nextTick'] });
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 10 }));
    await render(<GalleryScreen />);
    expect(await screen.findByText('Daily upload limit reached')).toBeOnTheScreen();
    expect(uploadButton()).toBeDisabled();
  });
});
