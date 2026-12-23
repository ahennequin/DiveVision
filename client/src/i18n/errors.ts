import type { TFunction } from 'i18next';

import { ApiError } from '@/api/client';

/** An error whose user-facing text is a translation key, resolved when it is shown. */
export class AppError extends Error {
  constructor(readonly i18nKey: string) {
    super(i18nKey);
    this.name = 'AppError';
  }
}

const AUTH_CODES = new Set([
  'invalid_credentials',
  'email_not_confirmed',
  'user_already_exists',
  'email_exists',
  'weak_password',
  'validation_failed',
  'over_request_rate_limit',
  'over_email_send_rate_limit',
  'signup_disabled',
  'same_password',
]);

/** Supabase's codes for a session the server no longer knows or that must sign in again. */
const SESSION_CODES = new Set(['session_expired', 'session_not_found', 'reauthentication_needed']);

/**
 * Client-written text for an error, never the server's sentence: an API error is looked up by
 * its `code`, then its status; auth failures by their Supabase code; anything else is generic.
 */
export function describeError(t: TFunction, error: unknown): string {
  if (error instanceof ApiError) {
    const failed = t('errors.api.failed', { status: error.status });
    const byStatus = t(`errors.api.status.${error.status}`, { defaultValue: failed });
    return error.code ? t(`errors.api.code.${error.code}`, { defaultValue: byStatus }) : byStatus;
  }
  if (error instanceof AppError) {
    return t(error.i18nKey);
  }
  return t('errors.generic');
}

/** A Supabase auth failure, keyed by its error `code`. */
export class AuthFailure extends AppError {
  constructor(readonly code: string | undefined) {
    super(
      code && SESSION_CODES.has(code)
        ? 'errors.auth.session_expired'
        : code && AUTH_CODES.has(code)
          ? `errors.auth.${code}`
          : 'errors.auth.generic',
    );
    this.name = 'AuthFailure';
  }
}
