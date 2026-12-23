import i18n, { setLanguage } from '@/i18n';
import { ApiError } from '@/api/client';
import { AppError, AuthFailure, describeError } from '@/i18n/errors';
import { PickPhotoError } from '@/lib/pickPhoto';

const t = i18n.t.bind(i18n);

afterEach(() => setLanguage('en'));

describe('describeError', () => {
  it('prefers the text for the error code over the status', () => {
    expect(describeError(t, new ApiError(429, 'daily_upload_limit_reached'))).toBe(
      'You have reached your daily upload limit. Try again tomorrow.',
    );
    expect(describeError(t, new ApiError(429, 'photo_limit_reached'))).toBe(
      'You have reached your photo limit. Delete some photos to upload more.',
    );
  });

  it('falls back to the status when the code is unknown or absent', () => {
    expect(describeError(t, new ApiError(429, 'brand_new_code'))).toBe(
      'You have reached a limit. Please try again later.',
    );
    expect(describeError(t, new ApiError(401))).toBe('Your session has expired. Please sign in again.');
  });

  it('names the status when nothing more specific exists', () => {
    expect(describeError(t, new ApiError(418))).toBe('The request failed (418). Please try again.');
  });

  it('is written in the current language', async () => {
    await setLanguage('fr');
    expect(describeError(t, new ApiError(429, 'daily_upload_limit_reached'))).toBe(
      "Vous avez atteint votre limite d'envois quotidienne. Réessayez demain.",
    );
  });

  it('never shows an unrecognised error message', () => {
    expect(describeError(t, new Error('relation "photos" does not exist'))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(describeError(t, new TypeError('Failed to fetch'))).toBe(
      'Could not reach DiveVision. Check your connection and try again.',
    );
  });

  it('resolves keyed errors and auth codes', () => {
    expect(describeError(t, new PickPhotoError('errors.pick.tooLarge'))).toBe(
      'This photo is larger than 25 MB.',
    );
    expect(describeError(t, new AppError('errors.signIn.missingFields'))).toBe(
      'Enter your email and password.',
    );
    expect(describeError(t, new AuthFailure('invalid_credentials'))).toBe('Wrong email or password.');
    expect(describeError(t, new AuthFailure('something_new'))).toBe(
      'Could not sign you in. Please try again.',
    );
  });
});
