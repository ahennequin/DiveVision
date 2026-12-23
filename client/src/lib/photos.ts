import type { RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';

/** Where a Photo's Enhancement Job is: see CONTEXT.md, "Photo Status". */
export type PhotoStatus = 'pending' | 'processing' | 'completed' | 'failed';

/** A `photos` row (supabase/migrations/). */
export type Photo = {
  id: string;
  user_id: string;
  original_path: string;
  processed_path: string | null;
  status: PhotoStatus;
  /** The gallery thumbnail in the Enhanced bucket; null before thumbnails existed or if it failed. */
  thumbnail_path: string | null;
  /** The gallery thumbnail of the Original, same bucket; null before it existed or if it failed. */
  original_thumbnail_path: string | null;
  /** The ~1600 px preview of the Enhanced Image the Photo screen shows; null before previews existed or if it failed. */
  preview_path: string | null;
  /** The ~1600 px preview of the Original, same bucket; null before it existed or if it failed. */
  original_preview_path: string | null;
  model_name: string;
  created_at: string;
  /** The EXIF capture date as the camera wrote it, with no time zone; null if the photo had none. */
  captured_at: string | null;
  /** Times the server retried an in-progress photo after a problem; above 0 means "retrying". */
  retry_count: number;
  failure_reason: 'unreadable_image' | 'internal_error' | null;
};

export const ORIGINALS_BUCKET = 'images';
export const ENHANCED_BUCKET = 'processedimages';
export const PAGE_SIZE = 24;
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isInProgress(photo: Photo): boolean {
  return photo.status === 'pending' || photo.status === 'processing';
}

/** What the gallery tile says about a Photo; `completed` has no badge. */
export type TileStatus = 'queued' | 'enhancing' | 'retrying' | 'failed' | 'enhanced';

export function tileStatus(photo: Photo): TileStatus {
  if (photo.status === 'completed') return 'enhanced';
  if (photo.status === 'failed') return 'failed';
  if (photo.retry_count > 0) return 'retrying';
  return photo.status === 'pending' ? 'queued' : 'enhancing';
}

/** The i18n key naming each tile status. */
export const TILE_STATUS_KEY: Record<TileStatus, string> = {
  queued: 'status.pending',
  enhancing: 'status.processing',
  retrying: 'status.retrying',
  failed: 'status.failed',
  enhanced: 'status.completed',
};

/**
 * The instant a Photo is ordered by: its capture date (read as UTC, since it has no zone, the
 * way the server's `taken_at` does), else its upload time.
 */
export function takenAt(photo: Photo): number {
  return photo.captured_at ? Date.parse(`${photo.captured_at}Z`) : Date.parse(photo.created_at);
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKeyOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * The calendar day a Photo is listed under (`YYYY-MM-DD`): the day of its capture date as the
 * camera wrote it, else its upload day in the User's own time zone.
 */
export function dayKey(photo: Photo): string {
  return photo.captured_at ? photo.captured_at.slice(0, 10) : dayKeyOf(new Date(photo.created_at));
}

/**
 * Newest day first, then newest first by `takenAt`, then by id. The day leads because a photo
 * with no capture date is listed under its local upload day, which `takenAt` alone (UTC) can
 * order after an earlier day's capture.
 */
export function compareTaken(a: Photo, b: Photo): number {
  const dayA = dayKey(a);
  const dayB = dayKey(b);
  if (dayA !== dayB) return dayA < dayB ? 1 : -1;
  return takenAt(b) - takenAt(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

export type DayGroup = { day: string; photos: Photo[] };

/** Photos grouped by day, newest day first, so a day is never split. */
export function groupByDay(photos: Photo[]): DayGroup[] {
  const groups = new Map<string, Photo[]>();
  for (const photo of photos) {
    const key = dayKey(photo);
    const group = groups.get(key);
    if (group) group.push(photo);
    else groups.set(key, [photo]);
  }
  return [...groups]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([day, list]) => ({ day, photos: list }));
}

/** Photos in the order the gallery shows them: newest day first, a day's Photos together. */
export function galleryOrder(photos: Photo[]): Photo[] {
  return groupByDay(photos).flatMap((group) => group.photos);
}

export type Neighbours = {
  /** 1-based place of the Photo in the gallery. */
  position: number;
  total: number;
  /** The Photo before it in gallery order (null at the start). */
  previousId: string | null;
  /** The Photo after it in gallery order (null at the end). */
  nextId: string | null;
};

/** Where `photoId` sits in the gallery, or null when it is not in `photos` (deleted, not loaded). */
export function neighboursOf(photos: Photo[], photoId: string): Neighbours | null {
  const ordered = galleryOrder(photos);
  const index = ordered.findIndex((p) => p.id === photoId);
  if (index < 0) return null;
  return {
    position: index + 1,
    total: ordered.length,
    previousId: index > 0 ? ordered[index - 1].id : null,
    nextId: index < ordered.length - 1 ? ordered[index + 1].id : null,
  };
}

/*
 * Every read filters on `user_id` explicitly instead of trusting RLS alone, so
 * Photos made public later (an additive SELECT policy) never appear here.
 */

/** `limit` of the User's Photos from `offset`, newest first by capture date (else upload date). */
export async function listMyPhotos(
  supabase: SupabaseClient,
  userId: string,
  offset = 0,
  limit = PAGE_SIZE,
): Promise<Photo[]> {
  const { data, error } = await supabase
    .from('photos')
    .select('*')
    .eq('user_id', userId)
    .order('taken_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) {
    throw new Error(error.message);
  }
  return data as Photo[];
}

/** One of the User's Photos, or null if it does not exist or is not theirs. */
export async function getMyPhoto(
  supabase: SupabaseClient,
  userId: string,
  photoId: string,
): Promise<Photo | null> {
  if (!UUID.test(photoId)) {
    return null;
  }
  const { data, error } = await supabase
    .from('photos')
    .select('*')
    .eq('user_id', userId)
    .eq('id', photoId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data as Photo | null;
}

/** Storage paths must sit in the User's own folder (`<user_id>/...`). */
function ownPath(userId: string, path: string | null): path is string {
  return path !== null && path.startsWith(`${userId}/`);
}

async function signPaths(
  supabase: SupabaseClient,
  bucket: string,
  paths: string[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) {
    return urls;
  }
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error) {
    throw new Error(error.message);
  }
  for (const item of data) {
    if (item.path && item.signedUrl) {
      urls.set(item.path, item.signedUrl);
    }
  }
  return urls;
}

/**
 * Signed URLs for each Photo's gallery tile, keyed by photo id: its thumbnail when it has one,
 * else the Enhanced Image of a completed photo (enhanced before thumbnails existed), else the
 * thumbnail of the Original (an in-progress or failed Photo). The full-size Original is never
 * signed for a tile, so a Photo with none of these has no URL.
 */
export async function signThumbnails(
  supabase: SupabaseClient,
  userId: string,
  photos: Photo[],
): Promise<Record<string, string>> {
  const pathOf = (p: Photo): string | null => {
    if (ownPath(userId, p.thumbnail_path)) return p.thumbnail_path;
    if (p.status === 'completed' && ownPath(userId, p.processed_path)) return p.processed_path;
    if (ownPath(userId, p.original_thumbnail_path)) return p.original_thumbnail_path;
    return null;
  };
  const wanted = photos.flatMap((p) => {
    const path = pathOf(p);
    return path ? [{ id: p.id, path }] : [];
  });
  const urls = await signPaths(supabase, ENHANCED_BUCKET, wanted.map((w) => w.path));

  const thumbnails: Record<string, string> = {};
  for (const w of wanted) {
    const url = urls.get(w.path);
    if (url) thumbnails[w.id] = url;
  }
  return thumbnails;
}

export type PhotoImages = {
  /** The full-size Original and Enhanced Image: what Download, Share and "Download the original" save. */
  original: string | null;
  enhanced: string | null;
  /**
   * The ~1600 px previews the Photo screen shows. A Photo without one (uploaded before previews
   * existed, or whose preview failed) has none: show the full-size image then (`previewOf`).
   */
  originalPreview?: string | null;
  enhancedPreview?: string | null;
};

/** What the Photo screen shows for an image: its preview when it has one, else the full-size file. */
export function previewOf(images: PhotoImages, which: 'original' | 'enhanced'): string | null {
  return (which === 'original' ? images.originalPreview : images.enhancedPreview) ?? images[which];
}

/**
 * Signed URLs for one Photo's Original and (once completed) Enhanced Image, and for the previews
 * the Photo screen shows in place of them. Signing only makes a link: nothing is downloaded
 * until the browser loads one.
 */
export async function signPhotoImages(
  supabase: SupabaseClient,
  userId: string,
  photo: Photo,
): Promise<PhotoImages> {
  const hasEnhanced = photo.status === 'completed' && ownPath(userId, photo.processed_path);
  const originalPreviewPath = ownPath(userId, photo.original_preview_path)
    ? photo.original_preview_path
    : null;
  const enhancedPreviewPath =
    hasEnhanced && ownPath(userId, photo.preview_path) ? photo.preview_path : null;
  const none = Promise.resolve(new Map<string, string>());
  const [original, enhanced, previews] = await Promise.all([
    ownPath(userId, photo.original_path)
      ? signPaths(supabase, ORIGINALS_BUCKET, [photo.original_path])
      : none,
    hasEnhanced ? signPaths(supabase, ENHANCED_BUCKET, [photo.processed_path as string]) : none,
    // Both previews live in the Enhanced bucket, next to the thumbnails.
    signPaths(
      supabase,
      ENHANCED_BUCKET,
      [originalPreviewPath, enhancedPreviewPath].filter((path): path is string => path !== null),
    ),
  ]);
  return {
    original: original.get(photo.original_path) ?? null,
    enhanced: hasEnhanced ? (enhanced.get(photo.processed_path as string) ?? null) : null,
    originalPreview: originalPreviewPath ? (previews.get(originalPreviewPath) ?? null) : null,
    enhancedPreview: enhancedPreviewPath ? (previews.get(enhancedPreviewPath) ?? null) : null,
  };
}

/**
 * Signed URLs of the Enhanced Images of the given completed Photos, keyed by photo id; a Photo
 * that is not completed, or whose image could not be signed, has no entry.
 */
export async function signEnhancedImages(
  supabase: SupabaseClient,
  userId: string,
  photos: Photo[],
): Promise<Record<string, string>> {
  const wanted = photos.flatMap((p) =>
    p.status === 'completed' && ownPath(userId, p.processed_path)
      ? [{ id: p.id, path: p.processed_path }]
      : [],
  );
  const urls = await signPaths(supabase, ENHANCED_BUCKET, wanted.map((w) => w.path));
  const signed: Record<string, string> = {};
  for (const w of wanted) {
    const url = urls.get(w.path);
    if (url) signed[w.id] = url;
  }
  return signed;
}

export type PhotoChange = RealtimePostgresChangesPayload<Photo>;

/** Apply one Realtime change to a newest-first list of the User's Photos. */
export function applyPhotoChange(photos: Photo[], userId: string, change: PhotoChange): Photo[] {
  if (change.eventType === 'DELETE') {
    const id = (change.old as Partial<Photo>).id;
    return photos.filter((p) => p.id !== id);
  }
  const row = change.new;
  if (row.user_id !== userId) {
    return photos;
  }
  const index = photos.findIndex((p) => p.id === row.id);
  if (index === -1) {
    if (change.eventType !== 'INSERT') return photos;
    // Newest day first, as the gallery groups; an upload lands in Today.
    const at = photos.findIndex((p) => compareTaken(row, p) < 0);
    return at === -1 ? [...photos, row] : [...photos.slice(0, at), row, ...photos.slice(at)];
  }
  const next = photos.slice();
  next[index] = row;
  return next;
}

/**
 * Follow changes to the User's `photos` rows over Realtime. `onSubscribed`
 * fires once the channel is live (and after each reconnect), so callers can
 * refetch whatever changed before it was. Returns an unsubscribe function.
 */
export function subscribeToMyPhotos(
  supabase: SupabaseClient,
  userId: string,
  onChange: (change: PhotoChange) => void,
  onSubscribed?: () => void,
): () => void {
  const channel = supabase
    .channel(`photos:${userId}:${Math.random().toString(36).slice(2)}`)
    .on<Photo>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'photos', filter: `user_id=eq.${userId}` },
      onChange,
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        onSubscribed?.();
      }
    });
  return () => {
    void supabase.removeChannel(channel);
  };
}
