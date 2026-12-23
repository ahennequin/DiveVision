import {
  formatReopening,
  isLimitCode,
  limitFromQuota,
  nearLimit,
  reopensAt,
} from '@/lib/quota';

const quota = (over: Partial<Record<string, number | string>> = {}) => ({
  photos_stored: 0,
  photos_limit: 50,
  uploads_today: 0,
  uploads_limit: 10,
  resets_at: '2026-12-24T00:00:00Z',
  ...over,
});

describe('nearLimit', () => {
  it('stays quiet below 80 % of both limits', () => {
    expect(nearLimit(quota({ photos_stored: 39, uploads_today: 7 }))).toBeNull();
  });

  it('starts at exactly 80 % of the stored-photos limit', () => {
    expect(nearLimit(quota({ photos_stored: 40 }))).toEqual({ kind: 'photos', used: 40, limit: 50 });
  });

  it('starts at exactly 80 % of the daily limit', () => {
    expect(nearLimit(quota({ uploads_today: 8 }))).toEqual({ kind: 'uploads', used: 8, limit: 10 });
  });

  it('reports the fuller limit when both are close', () => {
    expect(nearLimit(quota({ photos_stored: 41, uploads_today: 9 }))?.kind).toBe('uploads');
  });

  it('leaves a reached limit to the limit notice', () => {
    expect(nearLimit(quota({ uploads_today: 10 }))).toBeNull();
  });
});

describe('limitFromQuota', () => {
  it('is null below both limits', () => {
    expect(limitFromQuota(quota({ photos_stored: 49, uploads_today: 9 }))).toBeNull();
  });

  it('reopens the daily limit at the next reset, but never the photo limit by time', () => {
    expect(limitFromQuota(quota({ uploads_today: 10 }))).toEqual({
      code: 'daily_upload_limit_reached',
      until: Date.parse('2026-12-24T00:00:00Z'),
    });
    expect(limitFromQuota(quota({ photos_stored: 50 }))).toEqual({
      code: 'photo_limit_reached',
      until: null,
    });
  });

  it('prefers the daily limit when both are reached, as deleting cannot lift it', () => {
    expect(limitFromQuota(quota({ photos_stored: 50, uploads_today: 10 }))?.code).toBe(
      'daily_upload_limit_reached',
    );
  });
});

describe('reopensAt', () => {
  it('adds Retry-After to now, and has no time without it', () => {
    expect(reopensAt(1_000, 90)).toBe(91_000);
    expect(reopensAt(1_000, undefined)).toBeNull();
  });
});

it('knows the two limit codes', () => {
  expect(isLimitCode('photo_limit_reached')).toBe(true);
  expect(isLimitCode('daily_upload_limit_reached')).toBe(true);
  expect(isLimitCode('nope')).toBe(false);
});

describe('formatReopening across midnight UTC in a non-UTC zone', () => {
  const now = Date.parse('2026-12-23T23:30:00Z');
  const reset = reopensAt(now, 1800) as number; // Retry-After at 23:30Z: 00:00Z the next day

  it('is the local clock time, not UTC, when it is the same local day', () => {
    // New York is UTC-5: 18:30 -> 19:00 on 23 December.
    expect(formatReopening(reset, now, 'en-GB', 'America/New_York')).toBe('19:00');
  });

  it('adds the weekday when UTC midnight is another local day', () => {
    // Auckland is UTC+13: 12:30 -> 13:00 on 24 December, same local day...
    expect(formatReopening(reset, now, 'en-GB', 'Pacific/Auckland')).toBe('13:00');
    // ...but from 10:00Z (23:00 on the 23rd there) the reset is tomorrow, a Thursday.
    const earlier = Date.parse('2026-12-23T10:00:00Z');
    expect(formatReopening(reset, earlier, 'en-GB', 'Pacific/Auckland')).toMatch(/Thu.*13:00/);
  });

  it('formats in the language of the interface', () => {
    const earlier = Date.parse('2026-12-23T10:00:00Z');
    expect(formatReopening(reset, earlier, 'fr-FR', 'Pacific/Auckland')).toMatch(/jeu.*13:00/);
  });
});
