import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import GalleryScreen from '@/app/(app)/index';
import { notifyPhotoDeleted } from '@/lib/photoEvents';
import { PAGE_SIZE } from '@/lib/photos';
import { fakeSupabase, makePhoto } from '@/test-utils/fakeSupabase';

// The gallery wired to the real paging/Realtime hook over the offline Supabase fake.
let mockSupabase = fakeSupabase();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockSupabase.client }));
jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/api', () => ({
  // Usage well under the limits, so no notice joins the gallery.
  getApi: () => ({
    getQuota: () =>
      Promise.resolve({
        photos_stored: 0,
        photos_limit: 50,
        uploads_today: 0,
        uploads_limit: 10,
        resets_at: '2026-12-24T00:00:00Z',
      }),
  }),
}));
jest.mock('@/lib/auth', () => ({ useUserId: () => require('@/test-utils/fakeSupabase').USER_ID }));

const id = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, '0')}`;
const shot = (n: number, captured_at: string) => makePhoto({ id: id(n), captured_at });
const headings = () => screen.queryAllByTestId('day-heading');

it('renders a day split across two pages as one group', async () => {
  // 30 photos of one day (page 1 holds 24, page 2 the other 6), then one of the day before.
  const rows = [
    ...Array.from({ length: PAGE_SIZE + 6 }, (_, i) => shot(i, '2020-03-14T10:00:00')),
    shot(100, '2020-03-13T10:00:00'),
  ];
  mockSupabase = fakeSupabase(rows);
  await render(<GalleryScreen />);
  await waitFor(() => expect(headings()).toHaveLength(1));
  expect(within(headings()[0]).getByText(String(PAGE_SIZE))).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(headings()).toHaveLength(2));
  expect(within(headings()[0]).getByText('March 14, 2020')).toBeOnTheScreen();
  expect(within(headings()[0]).getByText(String(PAGE_SIZE + 6))).toBeOnTheScreen();
  expect(within(headings()[1]).getByText('March 13, 2020')).toBeOnTheScreen();
});

it('puts a Realtime insert under Today and drops a day heading with its last photo', async () => {
  const old = shot(1, '2020-03-14T10:00:00');
  mockSupabase = fakeSupabase([old]);
  await render(<GalleryScreen />);
  await waitFor(() => expect(headings()).toHaveLength(1));

  const fresh = makePhoto({ id: id(2), created_at: new Date().toISOString() });
  await act(async () => mockSupabase.emit({ eventType: 'INSERT', new: fresh }));
  expect(headings()).toHaveLength(2);
  expect(within(headings()[0]).getByText('Today')).toBeOnTheScreen();

  await act(async () => notifyPhotoDeleted(old.id));
  expect(headings()).toHaveLength(1);
  expect(screen.queryByText('March 14, 2020')).toBeNull();

  await act(async () => notifyPhotoDeleted(fresh.id));
  expect(headings()).toHaveLength(0);
  expect(screen.getByText('Upload your first photo')).toBeOnTheScreen();
});
