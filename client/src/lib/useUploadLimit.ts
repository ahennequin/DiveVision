import { useCallback, useEffect, useState } from 'react';

import { ApiError, type Quota } from '@/api/client';

import { getApi } from './api';
import { onPhotoDeleted } from './photoEvents';
import {
  isLimitCode,
  limitFromQuota,
  nearLimit,
  reopensAt,
  type Limit,
  type NearLimit,
} from './quota';

type UploadLimit = {
  /** The limit that blocks Upload right now, or null. */
  limit: Limit | null;
  /** The limit that is close but not reached, or null. */
  near: NearLimit | null;
  /** The current time (epoch ms) as of the last quota event, for formatting `limit.until`. */
  now: number;
  /** Re-read the usage: after an upload; deletions are picked up on their own. */
  refresh: () => void;
  /** Take a refused upload (429) into account; false when the error is not a quota refusal. */
  refuse: (error: unknown) => boolean;
};

// setTimeout overflows (and fires at once) beyond 2^31 - 1 ms.
const MAX_TIMEOUT = 2_147_483_647;

/**
 * Upload limits for the gallery: the usage from `GET /quota/` (re-read on mount, after an upload
 * and after a deletion) and the last refused upload. A failing usage route stays quiet: no
 * warning, and Upload stays enabled; the server still enforces the limits.
 */
export function useUploadLimit(): UploadLimit {
  const [quota, setQuota] = useState<Quota | null>(null);
  const [refused, setRefused] = useState<Limit | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(() => {
    getApi()
      .getQuota()
      .then(
        (next) => {
          setNow(Date.now());
          setQuota(next);
          // The usage is authoritative once it is known.
          setRefused(null);
        },
        () => {
          setNow(Date.now());
          setQuota(null);
        },
      );
  }, []);

  useEffect(() => {
    refresh();
    return onPhotoDeleted(() => {
      // A deletion lifts the photo limit even when the usage route cannot confirm it.
      setRefused((current) => (current?.code === 'photo_limit_reached' ? null : current));
      refresh();
    });
  }, [refresh]);

  const refuse = useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError) || error.status !== 429 || !isLimitCode(error.code)) {
        return false;
      }
      const at = Date.now();
      setNow(at);
      setRefused({
        code: error.code,
        until:
          error.code === 'daily_upload_limit_reached' ? reopensAt(at, error.retryAfter) : null,
      });
      refresh();
      return true;
    },
    [refresh],
  );

  const known = refused ?? (quota ? limitFromQuota(quota) : null);
  const limit = known && (known.until === null || known.until > now) ? known : null;
  const until = known?.until ?? null;

  // Reopen when the time comes: the counts reset at midnight UTC.
  useEffect(() => {
    if (until === null) return;
    const wait = until - Date.now();
    if (wait <= 0) return;
    const timer = setTimeout(() => {
      setNow(Date.now());
      refresh();
    }, Math.min(wait, MAX_TIMEOUT));
    return () => clearTimeout(timer);
  }, [until, refresh]);

  return { limit, near: quota && !limit ? nearLimit(quota) : null, now, refresh, refuse };
}
