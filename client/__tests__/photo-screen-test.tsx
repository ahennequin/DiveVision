import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ApiError, createApiClient } from '@/api/client';
import { AppError } from '@/i18n/errors';
import { ShareNeedsTap } from '@/lib/imageSaverTypes';
import PhotoScreen from '@/app/(app)/photos/[id]';
import { notifyPhotoDeleted } from '@/lib/photoEvents';
import { usePhoto } from '@/lib/usePhoto';
import { USER_ID, makePhoto } from '@/test-utils/fakeSupabase';
import { mockRouter, mockSearchParams } from '@/test-utils/mockRouter';

const mockApi = { uploadPhoto: jest.fn(), deletePhoto: jest.fn(), deleteAccount: jest.fn() };

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({ getApi: () => mockApi }));
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));
jest.mock('@/lib/usePhoto', () => ({ usePhoto: jest.fn() }));
jest.mock('@/lib/useMyPhotos', () => ({
  useMyPhotos: () => ({ photos: [], hasMore: false, loading: false, loadMore: jest.fn() }),
}));
const mockSaver = {
  canDownload: true,
  canShare: true,
  download: jest.fn(),
  prepareShare: jest.fn(),
};
const openShare = jest.fn();
// A getter: the mock factory runs before `mockSaver` is initialised.
jest.mock('@/lib/imageSaver', () => ({
  get imageSaver() {
    return mockSaver;
  },
}));
jest.mock('@/lib/photoEvents', () => ({ notifyPhotoDeleted: jest.fn() }));

const photo = makePhoto();
const show = (overrides: Partial<ReturnType<typeof usePhoto>>) =>
  jest.mocked(usePhoto).mockReturnValue({
    photo,
    images: { original: 'https://signed.test/original', enhanced: null },
    loading: false,
    notFound: false,
    error: null,
    ...overrides,
  });

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockSaver, { canDownload: true, canShare: true });
  mockSaver.download.mockResolvedValue(undefined);
  openShare.mockResolvedValue(undefined);
  mockSaver.prepareShare.mockResolvedValue(openShare);
  mockSearchParams.id = photo.id;
});

it('shows the before/after comparison once enhanced', async () => {
  show({
    photo: { ...photo, status: 'completed' },
    images: { original: 'https://signed.test/original', enhanced: 'https://signed.test/enhanced' },
  });
  await render(<PhotoScreen />);
  expect(usePhoto).toHaveBeenCalledWith(USER_ID, photo.id);
  expect(screen.getByTestId('before-after')).toBeOnTheScreen();
  expect(screen.getByTestId('before-image').props.source).toEqual({
    uri: 'https://signed.test/original',
  });
  expect(screen.getByTestId('after-image').props.source).toEqual({
    uri: 'https://signed.test/enhanced',
  });
});

it('shows the previews, not the full-size images, when the Photo has them', async () => {
  show({
    photo: { ...photo, status: 'completed' },
    images: {
      original: 'https://signed.test/original',
      enhanced: 'https://signed.test/enhanced',
      originalPreview: 'https://signed.test/original-preview',
      enhancedPreview: 'https://signed.test/enhanced-preview',
    },
  });
  await render(<PhotoScreen />);
  expect(screen.getByTestId('before-image').props.source).toEqual({
    uri: 'https://signed.test/original-preview',
  });
  expect(screen.getByTestId('after-image').props.source).toEqual({
    uri: 'https://signed.test/enhanced-preview',
  });
});

it('downloads the full-size files, not the previews', async () => {
  show({
    photo: { ...photo, status: 'completed' },
    images: {
      original: 'https://signed.test/original',
      enhanced: 'https://signed.test/enhanced',
      originalPreview: 'https://signed.test/original-preview',
      enhancedPreview: 'https://signed.test/enhanced-preview',
    },
  });
  await render(<PhotoScreen />);
  await fireEvent.press(screen.getByText('Download'));
  expect(mockSaver.download).toHaveBeenCalledWith(
    expect.objectContaining({ url: 'https://signed.test/enhanced' }),
  );
  await fireEvent.press(screen.getByText('Download the original'));
  expect(mockSaver.download).toHaveBeenLastCalledWith(
    expect.objectContaining({ url: 'https://signed.test/original' }),
  );
});

it('shows the Original preview while the enhancement is queued', async () => {
  show({
    images: {
      original: 'https://signed.test/original',
      enhanced: null,
      originalPreview: 'https://signed.test/original-preview',
    },
  });
  await render(<PhotoScreen />);
  expect(screen.getByTestId('original-image').props.source).toEqual({
    uri: 'https://signed.test/original-preview',
  });
});

it('shows the Original while the enhancement is queued', async () => {
  show({});
  await render(<PhotoScreen />);
  expect(screen.getByText('Waiting to be enhanced…')).toBeOnTheScreen();
  expect(screen.getByTestId('original-image')).toBeOnTheScreen();
  expect(screen.queryByTestId('before-after')).toBeNull();
});

const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown>;

describe('a failed photo', () => {
  it.each([
    ['unreadable_image', 'This file could not be read as an image. It may be damaged.'],
    [
      'internal_error',
      'Something went wrong while enhancing this photo. Your original is safe.',
    ],
    [null, 'Something went wrong while enhancing this photo. Your original is safe.'],
  ] as const)('says why it failed (%s)', async (failure_reason, sentence) => {
    show({ photo: { ...photo, status: 'failed', failure_reason } });
    await render(<PhotoScreen />);
    expect(screen.getByText('Enhancement failed')).toBeOnTheScreen();
    expect(screen.getByText(sentence)).toBeOnTheScreen();
  });

  it('shows the Original in greyscale, with Download the original and Delete but no retry', async () => {
    show({ photo: { ...photo, status: 'failed', failure_reason: 'unreadable_image' } });
    await render(<PhotoScreen />);
    const filter = flat(screen.getByTestId('original-image').props.style).filter;
    expect(filter).toBe('grayscale(1) brightness(0.55)');
    expect(screen.getByRole('button', { name: 'Download the original' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete photo' })).toBeOnTheScreen();
    expect(screen.queryByText(/retry|try again|upload it again/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /retry|try again/i })).toBeNull();
  });

  it('confirms deletion in place', async () => {
    show({ photo: { ...photo, status: 'failed', failure_reason: 'internal_error' } });
    mockApi.deletePhoto.mockResolvedValueOnce(undefined);
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete photo' }));
    expect(screen.getByText(/This cannot be undone/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(mockApi.deletePhoto).toHaveBeenCalledWith(photo.id);
  });
});

describe('retrying and enhancing', () => {
  it('says a problem occurred and is being retried automatically', async () => {
    show({ photo: { ...photo, status: 'processing', retry_count: 1 } });
    await render(<PhotoScreen />);
    expect(screen.getByText('There was a problem, trying again automatically')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });

  it('shows no retry notice for a first attempt', async () => {
    show({ photo: { ...photo, status: 'processing' } });
    await render(<PhotoScreen />);
    expect(screen.queryByText(/trying again/)).toBeNull();
  });

  it('dims the Original and sweeps it while enhancing', async () => {
    show({ photo: { ...photo, status: 'processing' } });
    await render(<PhotoScreen />);
    expect(screen.getByText('Bringing the colours back…')).toBeOnTheScreen();
    expect(screen.getByTestId('enhancing-sweep')).toBeOnTheScreen();
    const filter = flat(screen.getByTestId('original-image').props.style).filter;
    expect(filter).toBe('brightness(0.5) saturate(0.75)');
  });
});

it('has no call to a retry route in the API client', () => {
  const api = createApiClient({ baseUrl: 'https://api.test', getAccessToken: async () => null });
  expect(Object.keys(api).filter((name) => /retry/i.test(name))).toEqual([]);
  expect(Object.keys(mockApi).filter((name) => /retry/i.test(name))).toEqual([]);
});

const completed = () =>
  show({
    photo: { ...photo, status: 'completed', created_at: '2026-12-20T14:32:09Z' },
    images: { original: 'https://signed.test/original', enhanced: 'https://signed.test/enhanced' },
  });

describe('download and share', () => {
  it.each(['pending', 'processing', 'failed'] as const)(
    'offers no Download or Share while the photo is %s, only the Original',
    async (status) => {
      show({ photo: { ...photo, status } });
      await render(<PhotoScreen />);
      expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Download the original' })).toBeOnTheScreen();
    },
  );

  it('downloads the Enhanced Image as a JPEG with a readable name', async () => {
    completed();
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    expect(mockSaver.download).toHaveBeenCalledWith({
      url: 'https://signed.test/enhanced',
      filename: 'divevision-2026-12-20-1432-enhanced.jpg',
    });
  });

  it('downloads the Original from the quiet link', async () => {
    completed();
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Download the original' }));
    expect(mockSaver.download).toHaveBeenCalledWith({
      url: 'https://signed.test/original',
      filename: 'divevision-2026-12-20-1432-original.jpg',
    });
  });

  it('fetches nothing to share when the Photo screen opens', async () => {
    completed();
    await render(<PhotoScreen />);
    expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled();
    expect(mockSaver.prepareShare).not.toHaveBeenCalled();
    expect(mockSaver.download).not.toHaveBeenCalled();
  });

  it('fetches the full Enhanced Image on the Share tap, then shares it', async () => {
    completed();
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(mockSaver.prepareShare).toHaveBeenCalledWith({
      url: 'https://signed.test/enhanced',
      filename: 'divevision-2026-12-20-1432-enhanced.jpg',
    });
    await waitFor(() => expect(openShare).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Share' })).toBeOnTheScreen();
  });

  it('asks for a second tap when the first one expired during the fetch, and shares from the fetched file', async () => {
    completed();
    openShare.mockRejectedValueOnce(new ShareNeedsTap());
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    const ready = await screen.findByRole('button', { name: 'Ready - tap Share again' });
    expect(screen.queryByText('Could not share the image. Please try again.')).toBeNull();

    await fireEvent.press(ready);
    await waitFor(() => expect(openShare).toHaveBeenCalledTimes(2));
    expect(mockSaver.prepareShare).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Share' })).toBeOnTheScreen();
  });

  it('reports a refused share on a tap that needed no fetch', async () => {
    completed();
    openShare.mockRejectedValueOnce(new ShareNeedsTap()).mockRejectedValueOnce(new ShareNeedsTap());
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ready - tap Share again' }));
    expect(await screen.findByText('Could not share the image. Please try again.')).toBeOnTheScreen();
  });

  it('says so when the image to share cannot be fetched, and fetches it again on the next tap', async () => {
    completed();
    mockSaver.prepareShare.mockRejectedValueOnce(new AppError('errors.image.fetchFailed'));
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(
      await screen.findByText('Could not get the image. Check your connection and try again.'),
    ).toBeOnTheScreen();
    expect(openShare).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(openShare).toHaveBeenCalledTimes(1));
    expect(mockSaver.prepareShare).toHaveBeenCalledTimes(2);
  });

  it('offers no Share for a photo that is not completed', async () => {
    show({ photo: { ...photo, status: 'processing' } });
    await render(<PhotoScreen />);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(mockSaver.prepareShare).not.toHaveBeenCalled();
  });

  it('hides Share where the browser cannot share files', async () => {
    mockSaver.canShare = false;
    completed();
    await render(<PhotoScreen />);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Download' })).toBeOnTheScreen();
  });

  it('offers nothing to save on a platform with no saver yet', async () => {
    Object.assign(mockSaver, { canDownload: false, canShare: false });
    completed();
    await render(<PhotoScreen />);
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download the original' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete photo' })).toBeOnTheScreen();
  });

  it('says so when the image cannot be fetched, and lets the User try again', async () => {
    completed();
    mockSaver.download.mockRejectedValueOnce(new AppError('errors.image.fetchFailed'));
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    expect(
      await screen.findByText('Could not get the image. Check your connection and try again.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() =>
      expect(
        screen.queryByText('Could not get the image. Check your connection and try again.'),
      ).toBeNull(),
    );
    expect(mockSaver.download).toHaveBeenCalledTimes(2);
  });

  it('keeps the buttons from firing twice while one save is under way', async () => {
    completed();
    let finish: () => void = () => {};
    mockSaver.download.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    await render(<PhotoScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Download' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Download the original' }));
    expect(mockSaver.download).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });
});

it('handles a photo that does not exist', async () => {
  show({ photo: null, notFound: true });
  await render(<PhotoScreen />);
  expect(screen.getByText('This photo does not exist')).toBeOnTheScreen();
  expect(screen.getByText('It may have been deleted.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Back to my photos' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
});

it('deletes the photo through the API after confirmation', async () => {
  show({});
  mockApi.deletePhoto.mockResolvedValueOnce(undefined);
  await render(<PhotoScreen />);

  await fireEvent.press(screen.getByRole('button', { name: 'Delete photo' }));
  expect(mockApi.deletePhoto).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));

  expect(mockApi.deletePhoto).toHaveBeenCalledWith(photo.id);
  expect(notifyPhotoDeleted).toHaveBeenCalledWith(photo.id);
  expect(mockRouter.back).toHaveBeenCalled();
});

it('keeps the photo when deletion fails', async () => {
  show({});
  mockApi.deletePhoto.mockRejectedValueOnce(new ApiError(404));
  await render(<PhotoScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Delete photo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('This item no longer exists.')).toBeOnTheScreen();
  expect(notifyPhotoDeleted).not.toHaveBeenCalled();
  expect(mockRouter.back).not.toHaveBeenCalled();
});
