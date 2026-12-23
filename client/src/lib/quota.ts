import type { Quota } from '@/api/client';

export type LimitCode = 'photo_limit_reached' | 'daily_upload_limit_reached';

/** A limit that is reached: uploads are refused until `until` (epoch ms), or until a photo is deleted. */
export type Limit = { code: LimitCode; until: number | null };

/** Which limit is close, and how much of it is used. */
export type NearLimit = { kind: 'photos' | 'uploads'; used: number; limit: number };

/** The near-limit line shows from this share of either limit (ticket C6). */
export const NEAR_LIMIT_RATIO = 0.8;

export function isLimitCode(code: unknown): code is LimitCode {
  return code === 'photo_limit_reached' || code === 'daily_upload_limit_reached';
}

/** When a refused upload may be retried: now plus the 429's `Retry-After`, if it sent one. */
export function reopensAt(now: number, retryAfterSeconds: number | undefined): number | null {
  return retryAfterSeconds === undefined ? null : now + retryAfterSeconds * 1000;
}

/** The limit the usage says is reached; the daily one wins, as deleting photos cannot lift it. */
export function limitFromQuota(quota: Quota): Limit | null {
  if (quota.uploads_today >= quota.uploads_limit) {
    return { code: 'daily_upload_limit_reached', until: Date.parse(quota.resets_at) };
  }
  if (quota.photos_stored >= quota.photos_limit) {
    return { code: 'photo_limit_reached', until: null };
  }
  return null;
}

/** The fuller of the two limits when it is at 80 % or more but not yet reached. */
export function nearLimit(quota: Quota): NearLimit | null {
  const candidates: NearLimit[] = [
    { kind: 'photos', used: quota.photos_stored, limit: quota.photos_limit },
    { kind: 'uploads', used: quota.uploads_today, limit: quota.uploads_limit },
  ];
  const near = candidates
    .filter((c) => c.limit > 0 && c.used < c.limit && c.used / c.limit >= NEAR_LIMIT_RATIO)
    .sort((a, b) => b.used / b.limit - a.used / a.limit);
  return near[0] ?? null;
}

const CLOCK = { hour: '2-digit', minute: '2-digit' } as const;

/**
 * The reopening time in the User's own time zone: the clock time, with the weekday when it falls
 * on another local day than `now` (UTC midnight is a different local day for much of the world).
 * `timeZone` is for tests; the app uses the device's.
 */
export function formatReopening(at: number, now: number, locale: string, timeZone?: string): string {
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone });
  const options = day(at) === day(now) ? CLOCK : { weekday: 'short' as const, ...CLOCK };
  return new Date(at).toLocaleString(locale, { ...options, timeZone });
}
