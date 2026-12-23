/**
 * The version of the Terms and the Privacy policy a new User accepts at sign-up. Bump it
 * (ISO date of the text) whenever either legal text changes in substance; the legal pages (C9)
 * carry the same version.
 */
export const POLICY_VERSION = '2026-12-23';

/** Keys of the consent record in the User's auth metadata (`user_metadata`). */
export const CONSENT_VERSION_KEY = 'accepted_policy_version';
export const CONSENT_AT_KEY = 'accepted_policy_at';

/**
 * Shortest password Supabase accepts: `minimum_password_length` in `supabase/config.toml`
 * (`__tests__/policy-test.ts` keeps the two equal).
 */
export const MIN_PASSWORD_LENGTH = 6;
