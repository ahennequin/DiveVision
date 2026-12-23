import { act, render, renderHook, screen, waitFor } from '@testing-library/react-native';

import PhotoScreen from '@/app/(app)/photos/[id]';

import { notifyPhotoDeleted } from '@/lib/photoEvents';
import { PAGE_SIZE } from '@/lib/photos';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { usePhoto } from '@/lib/usePhoto';
import { OTHER_USER_ID, USER_ID, fakeSupabase, makePhoto } from '@/test-utils/fakeSupabase';
import { mockSearchParams } from '@/test-utils/mockRouter';

let mockSupabase = fakeSupabase();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockSupabase.client }));
jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));
jest.mock('@/lib/imageSaver', () => ({
  imageSaver: {
    canDownload: true,
    canShare: false,
    download: jest.fn(),
    prepareShare: jest.fn(() => new Promise(() => {})),
  },
}));

const pending = makePhoto({ id: 'bbbbbbbb-0000-4000-8000-000000000001' });
const processedPath = `${USER_ID}/${pending.id}.png`;

beforeEach(() => {
  mockSupabase = fakeSupabase([pending, makePhoto({ id: 'bbbbbbbb-0000-4000-8000-000000000002', user_id: OTHER_USER_ID })]);
});

describe('useMyPhotos', () => {
  it("loads only the User's photos and follows their status over Realtime", async () => {
    const { result, unmount } = await renderHook(() => useMyPhotos(USER_ID));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.photos).toEqual([pending]);
    expect(result.current.thumbnails[pending.id]).toBeUndefined();
    expect(mockSupabase.signed.map((s) => s.bucket)).not.toContain('images');

    const completed = { ...pending, status: 'completed' as const, processed_path: processedPath };
    await act(async () => {
      mockSupabase.emit({ eventType: 'UPDATE', new: completed });
    });
    expect(result.current.photos).toEqual([completed]);
    await waitFor(() =>
      expect(result.current.thumbnails[pending.id]).toBe(
        `https://signed.test/processedimages/${processedPath}`,
      ),
    );

    await unmount();
    expect(mockSupabase.subscriptions).toBe(0);
  });

  it('signs no tile URLs for a screen that only needs the list', async () => {
    const { result } = await renderHook(() => useMyPhotos(USER_ID, { thumbnails: false }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.photos).toEqual([pending]);
    const completed = { ...pending, status: 'completed' as const, processed_path: processedPath };
    await act(async () => {
      mockSupabase.emit({ eventType: 'UPDATE', new: completed });
    });
    expect(result.current.photos).toEqual([completed]);
    expect(mockSupabase.signed).toEqual([]);
    expect(result.current.thumbnails).toEqual({});
  });

  it('drops a photo deleted elsewhere in the app', async () => {
    const { result } = await renderHook(() => useMyPhotos(USER_ID));
    await waitFor(() => expect(result.current.photos).toHaveLength(1));
    await act(async () => notifyPhotoDeleted(pending.id));
    expect(result.current.photos).toEqual([]);
  });

  it('loads the next page without skipping a photo after one is deleted', async () => {
    const rows = Array.from({ length: PAGE_SIZE + 6 }, (_, i) =>
      makePhoto({ id: `cccccccc-0000-4000-8000-${String(i).padStart(12, '0')}` }),
    );
    mockSupabase = fakeSupabase(rows.slice());
    const { result } = await renderHook(() => useMyPhotos(USER_ID));
    await waitFor(() => expect(result.current.photos).toHaveLength(PAGE_SIZE));

    const deleted = rows[2];
    mockSupabase.rows.splice(mockSupabase.rows.indexOf(deleted), 1);
    await act(async () => notifyPhotoDeleted(deleted.id));
    await act(async () => result.current.loadMore());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.photos).toEqual(rows.filter((p) => p !== deleted));
    expect(result.current.hasMore).toBe(false);
  });

  describe.each([
    ['a reconnect refresh then Load more', ['refresh', 'loadMore'] as const],
    ['Load more then a reconnect refresh', ['loadMore', 'refresh'] as const],
  ])('with %s in flight together', (_name, order) => {
    it('keeps the caught-up status and every page exactly once', async () => {
      const rows = Array.from({ length: PAGE_SIZE + 6 }, (_, i) =>
        makePhoto({ id: `dddddddd-0000-4000-8000-${String(i).padStart(12, '0')}` }),
      );
      mockSupabase = fakeSupabase(rows.slice());
      const { result } = await renderHook(() => useMyPhotos(USER_ID));
      await waitFor(() => expect(result.current.photos).toHaveLength(PAGE_SIZE));

      const completed = { ...rows[0], status: 'completed' as const };
      mockSupabase.rows[0] = completed;
      const release = mockSupabase.hold();
      await act(async () => {
        for (const step of order) {
          if (step === 'refresh') mockSupabase.connect();
          else result.current.loadMore();
        }
      });
      expect(result.current.loading).toBe(true);

      await act(async () => release());
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.photos).toEqual([completed, ...rows.slice(1)]);
    });
  });
});

describe('usePhoto', () => {
  it('shows the Enhanced Image once the photo completes', async () => {
    const { result } = await renderHook(() => usePhoto(USER_ID, pending.id));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.photo?.status).toBe('pending');
    expect(result.current.images.enhanced).toBeNull();

    await act(async () => {
      mockSupabase.emit({
        eventType: 'UPDATE',
        new: { ...pending, status: 'completed', processed_path: processedPath },
      });
    });
    await waitFor(() =>
      expect(result.current.images.enhanced).toBe(
        `https://signed.test/processedimages/${processedPath}`,
      ),
    );
    expect(result.current.photo?.status).toBe('completed');
  });

  it("reports someone else's photo as not found", async () => {
    const { result } = await renderHook(() =>
      usePhoto(USER_ID, 'bbbbbbbb-0000-4000-8000-000000000002'),
    );
    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.photo).toBeNull();
  });
});

describe('the Photo screen over Realtime', () => {
  const retryNotice = 'There was a problem, trying again automatically';

  beforeEach(() => {
    mockSearchParams.id = pending.id;
  });

  // Payloads mirror the backend's updates in divevision/src/app/supabase_api.py:
  // record_photo_retry sets retry_count alone, mark_photo_completed resets it to 0
  // with the processed path, and mark_photo_failed leaves it untouched.
  it('shows the retrying notice when a retry is recorded and clears it on completion', async () => {
    await render(<PhotoScreen />);
    await waitFor(() => expect(screen.getByTestId('original-image')).toBeOnTheScreen());
    expect(screen.queryByText(retryNotice)).toBeNull();

    await act(async () => {
      mockSupabase.emit({ eventType: 'UPDATE', new: { ...pending, status: 'processing' } });
      mockSupabase.emit({
        eventType: 'UPDATE',
        new: { ...pending, status: 'processing', retry_count: 1 },
      });
    });
    await waitFor(() => expect(screen.getByText(retryNotice)).toBeOnTheScreen());

    await act(async () => {
      mockSupabase.emit({
        eventType: 'UPDATE',
        new: {
          ...pending,
          status: 'completed',
          retry_count: 0,
          processed_path: processedPath,
          thumbnail_path: null,
        },
      });
    });
    await waitFor(() => expect(screen.getByTestId('before-after')).toBeOnTheScreen());
    expect(screen.queryByText(retryNotice)).toBeNull();
  });

  it('replaces the retrying notice with the failure when the retries run out', async () => {
    await render(<PhotoScreen />);
    await act(async () => {
      mockSupabase.emit({
        eventType: 'UPDATE',
        new: { ...pending, status: 'processing', retry_count: 2 },
      });
    });
    await waitFor(() => expect(screen.getByText(retryNotice)).toBeOnTheScreen());

    await act(async () => {
      mockSupabase.emit({
        eventType: 'UPDATE',
        new: { ...pending, status: 'failed', retry_count: 2, failure_reason: 'internal_error' },
      });
    });
    await waitFor(() => expect(screen.getByText('Enhancement failed')).toBeOnTheScreen());
    expect(screen.queryByText(retryNotice)).toBeNull();
  });
});
