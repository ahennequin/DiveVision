import { fireEvent, render, screen } from '@testing-library/react-native';

import SignInScreen from '@/app/sign-in';
import { AuthFailure } from '@/i18n/errors';
import { signIn } from '@/lib/auth';
import { mockRouter, mockSearchParams } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({ signIn: jest.fn(), signUp: jest.fn() }));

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

it('asks to confirm the email after a sign-up that needs it', async () => {
  mockSearchParams.confirm = '1';
  await render(<SignInScreen />);
  expect(
    screen.getByText('Check your inbox to confirm your email, then sign in.'),
  ).toBeOnTheScreen();
});

it('shows the welcome panel with the live before/after and the promise', async () => {
  await render(<SignInScreen />);
  expect(screen.getByTestId('welcome-panel')).toBeOnTheScreen();
  expect(screen.getByText('Bring back the colours of your dive.')).toBeOnTheScreen();
  expect(screen.getByTestId('before-after')).toBeOnTheScreen();
});
