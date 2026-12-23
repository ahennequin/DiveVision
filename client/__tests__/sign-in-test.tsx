import { fireEvent, render, screen } from '@testing-library/react-native';

import SignInScreen from '@/app/sign-in';
import { AuthFailure } from '@/i18n/errors';
import { resendConfirmation, signIn } from '@/lib/auth';
import { mockRouter, mockSearchParams } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({
  signIn: jest.fn(),
  signUp: jest.fn(),
  resendConfirmation: jest.fn(),
}));

async function fillIn(email: string, password: string) {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockSearchParams)) delete mockSearchParams[key];
});

it('signs in with Supabase', async () => {
  await render(<SignInScreen />);
  await fillIn(' diver@example.com ', 'secret');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  expect(signIn).toHaveBeenCalledWith('diver@example.com', 'secret');
});

it('shows why sign-in failed', async () => {
  jest.mocked(signIn).mockRejectedValueOnce(new AuthFailure('invalid_credentials'));
  await render(<SignInScreen />);
  await fillIn('diver@example.com', 'wrong');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('Wrong email or password.')).toBeOnTheScreen();
});

it('asks for both fields before calling Supabase', async () => {
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  expect(screen.getByText('Enter your email and password.')).toBeOnTheScreen();
  expect(signIn).not.toHaveBeenCalled();
});

it('links to the sign-up route with the second button', async () => {
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'New here? Create an account' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/sign-up');
});

it('links to the forgot-password route', async () => {
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Forgot your password?' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/forgot-password');
});

describe('with an unconfirmed email', () => {
  beforeEach(() => {
    jest.mocked(signIn).mockRejectedValueOnce(new AuthFailure('email_not_confirmed'));
  });

  async function attempt() {
    await render(<SignInScreen />);
    await fillIn(' diver@example.com ', 'secret');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  }

  it('shows the warning instead of the raw error, with a resend', async () => {
    await attempt();
    expect(await screen.findByText('Confirm your email first')).toBeOnTheScreen();
    expect(screen.queryByText(/Wrong email/)).toBeNull();
    jest.mocked(resendConfirmation).mockResolvedValueOnce();
    await fireEvent.press(screen.getByRole('button', { name: 'Send the email again' }));
    expect(resendConfirmation).toHaveBeenCalledWith('diver@example.com');
    expect(await screen.findByText('The email was sent again.')).toBeOnTheScreen();
  });
});

it('shows the welcome panel with the live before/after and the promise', async () => {
  await render(<SignInScreen />);
  expect(screen.getByTestId('welcome-panel')).toBeOnTheScreen();
  expect(screen.getByText('Bring back the colours of your dive.')).toBeOnTheScreen();
  expect(screen.getByTestId('before-after')).toBeOnTheScreen();
});
