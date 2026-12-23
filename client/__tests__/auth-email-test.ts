import { AuthFailure } from '@/i18n/errors';
import { requestPasswordReset, resendConfirmation, updatePassword } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `https://app.test${path}` }));

const auth = {
  resend: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  updateUser: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getSupabase).mockReturnValue({ auth } as never);
  for (const fn of Object.values(auth)) fn.mockResolvedValue({ data: {}, error: null });
});

it('resends the sign-up confirmation', async () => {
  await resendConfirmation('a@b.test');
  expect(auth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'a@b.test' });
});

it('asks for the reset link to land on /reset-password', async () => {
  await requestPasswordReset('a@b.test');
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('a@b.test', {
    redirectTo: 'https://app.test/reset-password',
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
