import { act, fireEvent, render, screen } from '@testing-library/react-native';

import SignUpScreen from '@/app/sign-up';
import { AuthFailure } from '@/i18n/errors';
import { resendConfirmation, signUp } from '@/lib/auth';
import { MIN_PASSWORD_LENGTH, POLICY_VERSION } from '@/lib/policy';
import { mockRouter } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({
  signIn: jest.fn(),
  signUp: jest.fn(),
  resendConfirmation: jest.fn(),
}));

const CONSENT = 'I am 16 or older and I accept the Terms and the Privacy policy';

async function fillIn(email: string, password: string) {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.useRealTimers());

it('cannot create the account until the box is ticked', async () => {
  await render(<SignUpScreen />);
  await fillIn('new@example.com', 'secret1');
  const button = screen.getByRole('button', { name: 'Create account' });
  expect(button).toBeDisabled();
  await fireEvent.press(button);
  expect(signUp).not.toHaveBeenCalled();
});

it('cannot create the account from the keyboard either', async () => {
  await render(<SignUpScreen />);
  await fillIn('new@example.com', 'secret1');
  await fireEvent(screen.getByLabelText('Password'), 'submitEditing');
  expect(signUp).not.toHaveBeenCalled();
  expect(screen.getByRole('checkbox', { name: CONSENT })).not.toBeChecked();
});

it('creates the account with the policy version and the time of acceptance', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-23T10:30:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
  jest.mocked(signUp).mockResolvedValueOnce('signed-in');
  await render(<SignUpScreen />);
  await fillIn(' new@example.com ', 'secret1');
  await fireEvent.press(screen.getByRole('checkbox', { name: CONSENT }));
  const button = screen.getByRole('button', { name: 'Create account' });
  expect(button).toBeEnabled();
  await fireEvent.press(button);
  expect(signUp).toHaveBeenCalledWith('new@example.com', 'secret1', {
    version: POLICY_VERSION,
    acceptedAt: '2026-12-23T10:30:00.000Z',
  });
});

it('can also be submitted from the keyboard once the box is ticked', async () => {
  jest.mocked(signUp).mockResolvedValueOnce('signed-in');
  await render(<SignUpScreen />);
  await fillIn('new@example.com', 'secret1');
  await fireEvent.press(screen.getByRole('checkbox', { name: CONSENT }));
  await fireEvent(screen.getByLabelText('Password'), 'submitEditing');
  expect(signUp).toHaveBeenCalledTimes(1);
});

async function signUpNeedingConfirmation() {
  jest.mocked(signUp).mockResolvedValueOnce('confirm-email');
  await render(<SignUpScreen />);
  await fillIn('new@example.com', 'secret1');
  await fireEvent.press(screen.getByRole('checkbox', { name: CONSENT }));
  await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
}

describe('confirm your email', () => {
  it('replaces the form with the confirmation state naming the address', async () => {
    await signUpNeedingConfirmation();
    expect(await screen.findByText('Check your email')).toBeOnTheScreen();
    expect(screen.getByText(/new@example\.com/)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('starts the resend in its cooldown, counts down, then sends again and cools down again', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    await signUpNeedingConfirmation();
    const waiting = await screen.findByRole('button', { name: 'Send again in 60 s' });
    expect(waiting).toBeDisabled();
    await fireEvent.press(waiting);
    expect(resendConfirmation).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(screen.getByRole('button', { name: 'Send again in 30 s' })).toBeDisabled();

    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    jest.mocked(resendConfirmation).mockResolvedValueOnce();
    await fireEvent.press(screen.getByRole('button', { name: 'Send the email again' }));
    expect(resendConfirmation).toHaveBeenCalledWith('new@example.com');
    expect(await screen.findByText('The email was sent again.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send again in 60 s' })).toBeDisabled();
  });

  it('shows why a resend failed and lets the User try again at once', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    await signUpNeedingConfirmation();
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    jest.mocked(resendConfirmation).mockRejectedValueOnce(new AuthFailure('over_email_send_rate_limit'));
    await fireEvent.press(screen.getByRole('button', { name: 'Send the email again' }));
    expect(
      await screen.findByText('Too many attempts. Please wait a moment and try again.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send the email again' })).toBeEnabled();
  });

  it('offers to use another email, back at the form', async () => {
    await signUpNeedingConfirmation();
    await fireEvent.press(await screen.findByRole('button', { name: 'Use another email' }));
    expect(screen.getByLabelText('Email')).toBeOnTheScreen();
  });

  it('returns to sign in with the arrow button', async () => {
    await signUpNeedingConfirmation();
    await fireEvent.press(await screen.findByRole('button', { name: 'Back to sign in' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/sign-in');
  });
});

it('shows why sign-up failed', async () => {
  jest.mocked(signUp).mockRejectedValueOnce(new AuthFailure('user_already_exists'));
  await render(<SignUpScreen />);
  await fillIn('new@example.com', 'secret1');
  await fireEvent.press(screen.getByRole('checkbox', { name: CONSENT }));
  await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
  expect(
    await screen.findByText('An account with this email already exists. Sign in instead.'),
  ).toBeOnTheScreen();
});

it('hints at the minimum password length', async () => {
  await render(<SignUpScreen />);
  expect(screen.getByText(`At least ${MIN_PASSWORD_LENGTH} characters`)).toBeOnTheScreen();
});

it('links to the sign-in route with the second button', async () => {
  await render(<SignUpScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Have an account? Sign in' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/sign-in');
});
