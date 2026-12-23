import { fireEvent, render, screen } from '@testing-library/react-native';

import ResetPasswordScreen from '@/app/reset-password';
import { AuthFailure } from '@/i18n/errors';
import { updatePassword, useSession } from '@/lib/auth';
import { mockRouter } from '@/test-utils/mockRouter';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/auth', () => ({ updatePassword: jest.fn(), useSession: jest.fn() }));

const SIGNED_IN = { session: { user: { id: 'u' } } as never, loading: false };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue(SIGNED_IN);
});

it('saves the new password and ends in the gallery, signed in', async () => {
  jest.mocked(updatePassword).mockResolvedValueOnce();
  await render(<ResetPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('New password'), 'brand-new-1');
  await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
  expect(updatePassword).toHaveBeenCalledWith('brand-new-1');
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
});

it('asks for a password first', async () => {
  await render(<ResetPasswordScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
  expect(screen.getByText('Enter a new password.')).toBeOnTheScreen();
  expect(updatePassword).not.toHaveBeenCalled();
});

it('shows why saving failed and stays on the form', async () => {
  jest.mocked(updatePassword).mockRejectedValueOnce(new AuthFailure('weak_password'));
  await render(<ResetPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('New password'), 'x');
  await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
  expect(await screen.findByText('Choose a stronger password.')).toBeOnTheScreen();
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

describe('an expired or used link (no session)', () => {
  beforeEach(() => jest.mocked(useSession).mockReturnValue({ session: null, loading: false }));

  it('says so and offers a new one, not the form', async () => {
    await render(<ResetPasswordScreen />);
    expect(screen.getByText('This link has expired')).toBeOnTheScreen();
    expect(screen.queryByLabelText('New password')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Send a new one' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/forgot-password');
  });

  it('can go back to sign in', async () => {
    await render(<ResetPasswordScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to sign in' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/sign-in');
  });
});

it('does not call the link expired while the session is still loading', async () => {
  jest.mocked(useSession).mockReturnValue({ session: null, loading: true });
  await render(<ResetPasswordScreen />);
  expect(screen.queryByText('This link has expired')).toBeNull();
  expect(screen.queryByLabelText('New password')).toBeNull();
});
