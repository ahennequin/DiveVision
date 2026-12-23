import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';

import { neighboursOf, type Neighbours, type Photo } from './photos';

type Navigation = {
  /** Null while the Photo is not in the gallery list (still loading, or deleted). */
  neighbours: Neighbours | null;
  previous: () => void;
  next: () => void;
};

/** Only a deliberate, mostly horizontal drag counts as a swipe. */
export const SWIPE_DISTANCE = 60;

/** Which Photo a drag of (dx, dy) points at, if any: swiping left shows the next one. */
export function swipeDirection(dx: number, dy: number): 'previous' | 'next' | null {
  if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < 2 * Math.abs(dy)) return null;
  return dx < 0 ? 'next' : 'previous';
}

/**
 * Moving between the User's Photos in gallery order: `previous`/`next` for the arrows, swipes
 * and (on the web) the left/right arrow keys. The gallery list is whatever `photos` holds.
 */
export function usePhotoNavigation(photos: Photo[], photoId: string): Navigation {
  const router = useRouter();
  const neighbours = useMemo(() => neighboursOf(photos, photoId), [photos, photoId]);
  // The same screen with a new id, not a new route: Back still returns to the gallery however many
  // Photos were stepped through, and the screen keeps the gallery it has already loaded.
  const go = useCallback((id: string | null) => id && router.setParams({ id }), [router]);
  const previous = useCallback(() => void go(neighbours?.previousId ?? null), [go, neighbours]);
  const next = useCallback(() => void go(neighbours?.nextId ?? null), [go, neighbours]);

  const latest = useRef({ previous, next });
  useEffect(() => {
    latest.current = { previous, next };
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key === 'ArrowLeft') latest.current.previous();
      else if (event.key === 'ArrowRight') latest.current.next();
    };
    const doc = document;
    doc.addEventListener('keydown', onKeyDown);
    return () => doc.removeEventListener('keydown', onKeyDown);
  }, []);

  return { neighbours, previous, next };
}
