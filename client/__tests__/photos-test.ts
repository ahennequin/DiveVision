import type { Photo } from '@/lib/photos';
import {
  applyPhotoChange,
  dayKey,
  groupByDay,
  tileStatus,
  getMyPhoto,
  listMyPhotos,
  signEnhancedImages,
  previewOf,
  signPhotoImages,
  signThumbnails,
  subscribeToMyPhotos,
  type PhotoChange,
} from '@/lib/photos';
import { OTHER_USER_ID, USER_ID, fakeSupabase, makePhoto } from '@/test-utils/fakeSupabase';

const mine = makePhoto({ id: 'aaaaaaaa-0000-4000-8000-000000000001' });
const theirs = makePhoto({ id: 'aaaaaaaa-0000-4000-8000-000000000002', user_id: OTHER_USER_ID });

describe('listMyPhotos', () => {
  it("filters on the User's id rather than relying on RLS alone", async () => {
    const supabase = fakeSupabase([mine, theirs]);
    await expect(listMyPhotos(supabase.client, USER_ID)).resolves.toEqual([mine]);
    expect(supabase.filters[0]).toEqual([['user_id', USER_ID]]);
  });
});

describe('getMyPhoto', () => {
  it("returns the User's own photo", async () => {
    const supabase = fakeSupabase([mine]);
    await expect(getMyPhoto(supabase.client, USER_ID, mine.id)).resolves.toEqual(mine);
  });

  it("never returns someone else's photo", async () => {
    const supabase = fakeSupabase([theirs]);
    await expect(getMyPhoto(supabase.client, USER_ID, theirs.id)).resolves.toBeNull();
    expect(supabase.filters[0]).toContainEqual(['user_id', USER_ID]);
  });

  it('treats a malformed id as not found without querying', async () => {
    const supabase = fakeSupabase([mine]);
    await expect(getMyPhoto(supabase.client, USER_ID, 'not-a-uuid')).resolves.toBeNull();
    expect(supabase.filters).toHaveLength(0);
  });
});

describe('signing image URLs', () => {
  const completed = makePhoto({
    id: 'aaaaaaaa-0000-4000-8000-000000000003',
    status: 'completed',
    processed_path: `${USER_ID}/aaaaaaaa-0000-4000-8000-000000000003.png`,
  });

  it('uses the Enhanced Image as thumbnail once completed, and never signs an Original', async () => {
    const failed = makePhoto({ id: 'aaaaaaaa-0000-4000-8000-000000000005', status: 'failed' });
    const supabase = fakeSupabase();
    const urls = await signThumbnails(supabase.client, USER_ID, [mine, completed, failed]);
    expect(urls).toEqual({
      [completed.id]: `https://signed.test/processedimages/${completed.processed_path}`,
    });
    expect(supabase.signed).toEqual([
      { bucket: 'processedimages', paths: [completed.processed_path] },
    ]);
  });

  it('requests the thumbnail object, not the full-size file, when thumbnail_path is set', async () => {
    const withThumbnail = makePhoto({
      id: 'aaaaaaaa-0000-4000-8000-000000000004',
      status: 'completed',
      processed_path: `${USER_ID}/aaaaaaaa-0000-4000-8000-000000000004.png`,
      thumbnail_path: `${USER_ID}/aaaaaaaa-0000-4000-8000-000000000004-thumb.jpg`,
    });
    const supabase = fakeSupabase();
    const urls = await signThumbnails(supabase.client, USER_ID, [withThumbnail]);
    expect(urls).toEqual({
      [withThumbnail.id]: `https://signed.test/processedimages/${withThumbnail.thumbnail_path}`,
    });
    expect(supabase.signed).toEqual([
      { bucket: 'processedimages', paths: [withThumbnail.thumbnail_path] },
    ]);
  });

  it('signs the Original thumbnail, never the Original, for an in-progress or failed photo', async () => {
    const thumb = (n: string) =>
      `${USER_ID}/aaaaaaaa-0000-4000-8000-00000000001${n}_orig_thumb.jpg`;
    const photos = ['pending', 'processing', 'failed'].map((status, i) =>
      makePhoto({
        id: `aaaaaaaa-0000-4000-8000-00000000001${i}`,
        status: status as Photo['status'],
        original_thumbnail_path: thumb(String(i)),
      }),
    );
    const supabase = fakeSupabase();
    const urls = await signThumbnails(supabase.client, USER_ID, photos);
    expect(urls).toEqual(
      Object.fromEntries(
        photos.map((p) => [
          p.id,
          `https://signed.test/processedimages/${p.original_thumbnail_path}`,
        ]),
      ),
    );
    expect(supabase.signed).toEqual([
      { bucket: 'processedimages', paths: photos.map((p) => p.original_thumbnail_path) },
    ]);
  });

  it('prefers the Enhanced thumbnail once completed', async () => {
    const done = makePhoto({
      id: 'aaaaaaaa-0000-4000-8000-000000000020',
      status: 'completed',
      processed_path: `${USER_ID}/x.jpg`,
      thumbnail_path: `${USER_ID}/x_thumb.jpg`,
      original_thumbnail_path: `${USER_ID}/x_orig_thumb.jpg`,
    });
    const supabase = fakeSupabase();
    await signThumbnails(supabase.client, USER_ID, [done]);
    expect(supabase.signed).toEqual([{ bucket: 'processedimages', paths: [done.thumbnail_path] }]);
  });

  it("refuses an Original thumbnail path outside the User's folder", async () => {
    const stray = makePhoto({
      status: 'pending',
      original_thumbnail_path: `${OTHER_USER_ID}/x_orig_thumb.jpg`,
    });
    const supabase = fakeSupabase();
    await expect(signThumbnails(supabase.client, USER_ID, [stray])).resolves.toEqual({});
    expect(supabase.signed).toEqual([]);
  });

  it("refuses a thumbnail path outside the User's folder", async () => {
    const stray = makePhoto({
      status: 'completed',
      processed_path: `${OTHER_USER_ID}/x.png`,
      thumbnail_path: `${OTHER_USER_ID}/x-thumb.jpg`,
    });
    const supabase = fakeSupabase();
    await expect(signThumbnails(supabase.client, USER_ID, [stray])).resolves.toEqual({});
    expect(supabase.signed).toEqual([]);
  });

  it("refuses to sign paths outside the User's folder", async () => {
    const supabase = fakeSupabase();
    const stray = makePhoto({ original_path: `${OTHER_USER_ID}/x.jpg` });
    await expect(signThumbnails(supabase.client, USER_ID, [stray])).resolves.toEqual({});
    expect(supabase.signed).toEqual([]);
  });

  it('signs both images of a completed photo', async () => {
    const supabase = fakeSupabase();
    await expect(signPhotoImages(supabase.client, USER_ID, completed)).resolves.toEqual({
      original: `https://signed.test/images/${completed.original_path}`,
      enhanced: `https://signed.test/processedimages/${completed.processed_path}`,
      originalPreview: null,
      enhancedPreview: null,
    });
  });

  it('signs the previews of a completed photo along with the full-size images', async () => {
    const withPreviews = makePhoto({
      ...completed,
      preview_path: `${USER_ID}/aaaaaaaa-0000-4000-8000-000000000003_preview.jpg`,
      original_preview_path: `${USER_ID}/aaaaaaaa-0000-4000-8000-000000000003_orig_preview.jpg`,
    });
    const supabase = fakeSupabase();
    const images = await signPhotoImages(supabase.client, USER_ID, withPreviews);
    expect(images).toEqual({
      original: `https://signed.test/images/${withPreviews.original_path}`,
      enhanced: `https://signed.test/processedimages/${withPreviews.processed_path}`,
      originalPreview: `https://signed.test/processedimages/${withPreviews.original_preview_path}`,
      enhancedPreview: `https://signed.test/processedimages/${withPreviews.preview_path}`,
    });
    expect(previewOf(images, 'original')).toBe(images.originalPreview);
    expect(previewOf(images, 'enhanced')).toBe(images.enhancedPreview);
  });

  it('falls back to the full-size image when a photo has no preview', async () => {
    const supabase = fakeSupabase();
    const images = await signPhotoImages(supabase.client, USER_ID, completed);
    expect(previewOf(images, 'original')).toBe(images.original);
    expect(previewOf(images, 'enhanced')).toBe(images.enhanced);
  });

  it('shows the Original preview of a photo still being enhanced, with no Enhanced one', async () => {
    const waiting = makePhoto({
      ...mine,
      original_preview_path: `${USER_ID}/${mine.id}_orig_preview.jpg`,
      preview_path: `${USER_ID}/${mine.id}_preview.jpg`,
    });
    const supabase = fakeSupabase();
    const images = await signPhotoImages(supabase.client, USER_ID, waiting);
    expect(images.originalPreview).toBe(
      `https://signed.test/processedimages/${waiting.original_preview_path}`,
    );
    expect(images.enhancedPreview).toBeNull();
  });

  it("refuses to sign previews outside the User's folder", async () => {
    const stray = makePhoto({
      ...completed,
      preview_path: `${OTHER_USER_ID}/x_preview.jpg`,
      original_preview_path: `${OTHER_USER_ID}/x_orig_preview.jpg`,
    });
    const supabase = fakeSupabase();
    const images = await signPhotoImages(supabase.client, USER_ID, stray);
    expect(images.originalPreview).toBeNull();
    expect(images.enhancedPreview).toBeNull();
    expect(supabase.signed.flatMap((s) => s.paths)).not.toContain(`${OTHER_USER_ID}/x_preview.jpg`);
  });

  it('has no Enhanced Image before completion', async () => {
    const supabase = fakeSupabase();
    const images = await signPhotoImages(supabase.client, USER_ID, mine);
    expect(images.enhanced).toBeNull();
    expect(supabase.signed.map((s) => s.bucket)).toEqual(['images']);
  });
});

describe('applyPhotoChange', () => {
  const change = (eventType: PhotoChange['eventType'], row: object, old: object = {}) =>
    ({ eventType, new: row, old }) as PhotoChange;

  it('prepends a new photo', () => {
    const fresh = makePhoto({ id: 'aaaaaaaa-0000-4000-8000-000000000009' });
    expect(applyPhotoChange([mine], USER_ID, change('INSERT', fresh))).toEqual([fresh, mine]);
  });

  it('updates a photo status in place', () => {
    const done = { ...mine, status: 'completed' as const };
    expect(applyPhotoChange([mine], USER_ID, change('UPDATE', done))).toEqual([done]);
  });

  it('ignores updates to photos it does not show, and other Users', () => {
    expect(applyPhotoChange([mine], USER_ID, change('UPDATE', theirs))).toEqual([mine]);
    expect(applyPhotoChange([], USER_ID, change('INSERT', theirs))).toEqual([]);
  });

  it('removes a deleted photo', () => {
    expect(applyPhotoChange([mine], USER_ID, change('DELETE', {}, { id: mine.id }))).toEqual([]);
  });
});

describe('subscribeToMyPhotos', () => {
  it("listens to the User's photos rows only, and unsubscribes", () => {
    const supabase = fakeSupabase();
    const onChange = jest.fn();
    const onSubscribed = jest.fn();
    const unsubscribe = subscribeToMyPhotos(supabase.client, USER_ID, onChange, onSubscribed);

    expect(supabase.channelFilters).toEqual([
      { event: '*', schema: 'public', table: 'photos', filter: `user_id=eq.${USER_ID}` },
    ]);
    supabase.connect();
    expect(onSubscribed).toHaveBeenCalled();
    supabase.emit({ eventType: 'UPDATE', new: mine });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ new: mine }));

    unsubscribe();
    expect(supabase.client.removeChannel).toHaveBeenCalled();
  });
});

describe('tileStatus', () => {
  it.each([
    [{ status: 'pending' }, 'queued'],
    [{ status: 'processing' }, 'enhancing'],
    [{ status: 'pending', retry_count: 1 }, 'retrying'],
    [{ status: 'processing', retry_count: 3 }, 'retrying'],
    [{ status: 'completed', retry_count: 0 }, 'enhanced'],
    [{ status: 'failed', retry_count: 2 }, 'failed'],
  ] as const)('%j is %s', (overrides, expected) => {
    expect(tileStatus(makePhoto(overrides))).toBe(expected);
  });
});

describe('days', () => {
  const day = (id: number, extra = {}) =>
    makePhoto({ id: `ffffffff-0000-4000-8000-${String(id).padStart(12, '0')}`, ...extra });

  it('lists a photo under its capture day, else its local upload day', () => {
    expect(dayKey(day(1, { captured_at: '2020-03-14T23:59:59' }))).toBe('2020-03-14');
    const uploaded = new Date(2020, 4, 1, 0, 30); // 00:30 local, whatever the zone
    expect(dayKey(day(2, { created_at: uploaded.toISOString() }))).toBe('2020-05-01');
  });

  it('puts a later local upload day above an earlier capture day the list ordered first', () => {
    // UTC+10, 08:00 on 14 March: uploaded at 22:00 UTC on the 13th, after a photo shot at 23:00
    // on the 13th in the server's order, yet listed under the 14th.
    const shotLate = day(1, { captured_at: '2020-03-13T23:00:00' });
    const uploaded = day(2, { created_at: new Date(2020, 2, 14, 8).toISOString() });
    expect(groupByDay([shotLate, uploaded]).map((g) => [g.day, g.photos])).toEqual([
      ['2020-03-14', [uploaded]],
      ['2020-03-13', [shotLate]],
    ]);
    const insert = { eventType: 'INSERT', new: uploaded, old: {} } as unknown as PhotoChange;
    expect(applyPhotoChange([shotLate], USER_ID, insert)).toEqual([uploaded, shotLate]);
  });

  it('groups by day, newest first, never splitting a day', () => {
    const a = day(1, { captured_at: '2020-03-14T10:00:00' });
    const b = day(2, { captured_at: '2020-03-13T10:00:00' });
    const c = day(3, { captured_at: '2020-03-14T09:00:00' });
    expect(groupByDay([a, b, c]).map((g) => [g.day, g.photos])).toEqual([
      ['2020-03-14', [a, c]],
      ['2020-03-13', [b]],
    ]);
  });

  it('orders the list by the date the gallery groups by, not the upload date', async () => {
    const supabase = fakeSupabase([day(1)]);
    const order = jest.fn();
    const from = supabase.client.from.bind(supabase.client);
    jest.spyOn(supabase.client, 'from').mockImplementation((table: string) => {
      const builder = from(table) as unknown as { order: (...a: unknown[]) => unknown };
      const original = builder.order.bind(builder);
      builder.order = (...args: unknown[]) => (order(...args), original(...args));
      return builder as never;
    });
    await listMyPhotos(supabase.client, USER_ID);
    expect(order.mock.calls[0]).toEqual(['taken_at', { ascending: false }]);
  });

  it('inserts a new photo in date order, an upload landing first', () => {
    const old = day(1, { captured_at: '2020-03-14T10:00:00' });
    const fresh = day(2, { created_at: new Date().toISOString() });
    const shot = day(3, { captured_at: '2020-03-15T10:00:00' });
    const insert = (row: typeof old) =>
      ({ eventType: 'INSERT', new: row, old: {} }) as unknown as PhotoChange;
    expect(applyPhotoChange([old], USER_ID, insert(fresh))).toEqual([fresh, old]);
    expect(applyPhotoChange([old], USER_ID, insert(shot))).toEqual([shot, old]);
  });
});

describe('signEnhancedImages', () => {
  const completed = (n: number, path: string | null) =>
    makePhoto({
      id: `aaaaaaaa-0000-4000-8000-00000000010${n}`,
      status: 'completed',
      processed_path: path,
    });

  it('signs the Enhanced Image of each completed Photo of the User in one batch', async () => {
    const supabase = fakeSupabase();
    const a = completed(1, `${USER_ID}/a.jpg`);
    const b = completed(2, `${USER_ID}/b.jpg`);
    const urls = await signEnhancedImages(supabase.client, USER_ID, [a, b]);
    expect(urls).toEqual({
      [a.id]: `https://signed.test/processedimages/${USER_ID}/a.jpg`,
      [b.id]: `https://signed.test/processedimages/${USER_ID}/b.jpg`,
    });
    expect(supabase.signed).toEqual([{ bucket: 'processedimages', paths: [`${USER_ID}/a.jpg`, `${USER_ID}/b.jpg`] }]);
  });

  it('skips Photos that are not completed or whose path is not in the User’s folder', async () => {
    const supabase = fakeSupabase();
    const foreign = completed(3, `${OTHER_USER_ID}/c.jpg`);
    const processing = makePhoto({ status: 'processing', processed_path: `${USER_ID}/d.jpg` });
    await expect(
      signEnhancedImages(supabase.client, USER_ID, [foreign, processing, completed(4, null)]),
    ).resolves.toEqual({});
    expect(supabase.signed).toEqual([]);
  });
});
