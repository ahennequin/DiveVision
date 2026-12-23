import { useEffect, useSyncExternalStore } from 'react';

import type { Photo } from './photos';

/** The part of the gallery's list another screen can reuse (the Photo screen's previous/next). */
export type GalleryList = {
  photos: Photo[];
  hasMore: boolean;
  loading: boolean;
  error: Error | null;
  loadMore: () => void;
};

let current: { userId: string; list: GalleryList } | null = null;
const listeners = new Set<() => void>();

function publish(next: typeof current) {
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Offer the mounted gallery's list to other screens while the gallery stays mounted. */
export function useShareGallery(userId: string, { photos, hasMore, loading, error, loadMore }: GalleryList) {
  useEffect(() => {
    publish({ userId, list: { photos, hasMore, loading, error, loadMore } });
  }, [userId, photos, hasMore, loading, error, loadMore]);
  useEffect(() => () => publish(null), []);
}

/** The mounted gallery's list for this User, or null when no gallery is mounted (a deep link). */
export function useSharedGallery(userId: string): GalleryList | null {
  const shared = useSyncExternalStore(subscribe, () => current);
  return shared && shared.userId === userId ? shared.list : null;
}
