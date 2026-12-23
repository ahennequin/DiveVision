import { fireEvent, render, screen } from '@testing-library/react-native';

import SignUpScreen from '@/app/sign-up';
import { AuthFailure } from '@/i18n/errors';
import { signUp } from '@/lib/auth';
import { MIN_PASSWORD_LENGTH, POLICY_VERSION } from '@/lib/policy';
import { mockRouter } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({ signIn: jest.fn(), signUp: jest.fn() }));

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

it('goes to sign-in with the confirmation notice when the email must be confirmed', async () => {
  jest.mocked(signUp).mockResolvedValueOnce('confirm-email');
  await render(<SignUpScreen />);
  await fillIn('new@example.com', 'secret1');
  await fireEvent.press(screen.getByRole('checkbox', { name: CONSENT }));
  await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
  expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/sign-in', params: { confirm: '1' } });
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
