import { fireEvent, render, screen } from '@testing-library/react-native';

import ForgotPasswordScreen from '@/app/forgot-password';
import { AuthFailure } from '@/i18n/errors';
import { requestPasswordReset } from '@/lib/auth';
import { mockRouter } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({ requestPasswordReset: jest.fn() }));

const NEUTRAL = 'If an account exists for that email, a reset link is on its way.';

beforeEach(() => jest.clearAllMocks());

async function ask(email: string) {
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.press(screen.getByRole('button', { name: 'Send the reset link' }));
}

it('answers neutrally, naming no account, for any email', async () => {
  jest.mocked(requestPasswordReset).mockResolvedValueOnce();
  await ask(' nobody@example.com ');
  expect(requestPasswordReset).toHaveBeenCalledWith('nobody@example.com');
  expect(await screen.findByText(NEUTRAL)).toBeOnTheScreen();
  expect(screen.queryByLabelText('Email')).toBeNull();
});

it('asks for the email before calling Supabase', async () => {
  await ask('  ');
  expect(screen.getByText('Enter your email.')).toBeOnTheScreen();
  expect(requestPasswordReset).not.toHaveBeenCalled();
});

it('shows a failure such as a rate limit instead of the neutral answer', async () => {
  jest.mocked(requestPasswordReset).mockRejectedValueOnce(new AuthFailure('over_email_send_rate_limit'));
  await ask('diver@example.com');
  expect(
    await screen.findByText('Too many attempts. Please wait a moment and try again.'),
  ).toBeOnTheScreen();
  expect(screen.queryByText(NEUTRAL)).toBeNull();
});

it('goes back to sign in with the arrow button', async () => {
  await render(<ForgotPasswordScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Back to sign in' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/sign-in');
});
