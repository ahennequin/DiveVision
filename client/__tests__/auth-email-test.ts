import { AuthSessionMissingError } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { AuthFailure } from '@/i18n/errors';
import { requestPasswordReset, resendConfirmation, signUp, updatePassword } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

const auth = {
  resend: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  signUp: jest.fn(),
  updateUser: jest.fn(),
};
const consent = { version: 'v1', acceptedAt: '2026-12-23T10:30:00.000Z' };
const originalOS = Platform.OS;

function onPlatform(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true, writable: true });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getSupabase).mockReturnValue({ auth } as never);
  for (const fn of Object.values(auth)) fn.mockResolvedValue({ data: {}, error: null });
});

afterEach(() => {
  onPlatform(originalOS);
  delete process.env.EXPO_PUBLIC_WEB_URL;
  delete (globalThis as { location?: unknown }).location;
});

it('resends the sign-up confirmation', async () => {
  await resendConfirmation('a@b.test');
  expect(auth.resend.mock.calls[0][0]).toMatchObject({ type: 'signup', email: 'a@b.test' });
});

describe('emailed links open the web app', () => {
  it('on the web, at the current origin', async () => {
    onPlatform('web');
    (globalThis as { location?: unknown }).location = { origin: 'https://web.test' };
    await requestPasswordReset('a@b.test');
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('a@b.test', {
      redirectTo: 'https://web.test/reset-password',
    });
    await signUp('a@b.test', 'secret1', consent);
    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe('https://web.test/');
    await resendConfirmation('a@b.test');
    expect(auth.resend.mock.calls[0][0].options.emailRedirectTo).toBe('https://web.test/');
  });

  it('on native, at EXPO_PUBLIC_WEB_URL without its trailing slash', async () => {
    onPlatform('ios');
    process.env.EXPO_PUBLIC_WEB_URL = 'https://divevision.test/ ';
    await requestPasswordReset('a@b.test');
    expect(auth.resetPasswordForEmail.mock.calls[0][1]).toEqual({
      redirectTo: 'https://divevision.test/reset-password',
    });
    await signUp('a@b.test', 'secret1', consent);
    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe('https://divevision.test/');
    await resendConfirmation('a@b.test');
    expect(auth.resend.mock.calls[0][0].options.emailRedirectTo).toBe('https://divevision.test/');
  });

  it('on native without EXPO_PUBLIC_WEB_URL, leaving Supabase to use its site URL', async () => {
    onPlatform('android');
    await requestPasswordReset('a@b.test');
    expect(auth.resetPasswordForEmail.mock.calls[0][1].redirectTo).toBeUndefined();
    await signUp('a@b.test', 'secret1', consent);
    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBeUndefined();
    await resendConfirmation('a@b.test');
    expect(auth.resend.mock.calls[0][0].options.emailRedirectTo).toBeUndefined();
  });
});

it('updates the password of the current session', async () => {
  await updatePassword('new-secret');
  expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new-secret' });
});

it('turns a Supabase error into an AuthFailure keyed by its code', async () => {
  auth.updateUser.mockResolvedValue({ data: {}, error: { code: 'same_password' } });
  await expect(updatePassword('x')).rejects.toBeInstanceOf(AuthFailure);
  await expect(updatePassword('x')).rejects.toMatchObject({ code: 'same_password' });
});

it('reports a session the server no longer knows as expired', async () => {
  // What supabase-js returns when the server answers `session_not_found` (signed out elsewhere).
  auth.updateUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
  await expect(updatePassword('x')).rejects.toMatchObject({ i18nKey: 'errors.auth.session_expired' });
});
