import { fireEvent, render, screen } from '@testing-library/react-native';

import ChangePasswordScreen from '@/app/(app)/change-password';
import { AuthFailure } from '@/i18n/errors';
import { updatePassword, useSession } from '@/lib/auth';

jest.mock('@/lib/auth', () => ({ updatePassword: jest.fn(), useSession: jest.fn() }));

const SIGNED_IN = { session: { user: { id: 'u' } } as never, loading: false };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue(SIGNED_IN);
});

const submit = async (password: string) => {
  await fireEvent.changeText(screen.getByLabelText('New password'), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
};

it('saves the new password and says so', async () => {
  jest.mocked(updatePassword).mockResolvedValueOnce();
  await render(<ChangePasswordScreen />);
  await submit('brand-new-1');
  expect(updatePassword).toHaveBeenCalledWith('brand-new-1');
  expect(await screen.findByText('Your password has been changed.')).toBeOnTheScreen();
});

it('refuses a password that is too short without calling the server', async () => {
  await render(<ChangePasswordScreen />);
  await submit('abc');
  expect(screen.getByText('This password is too short. Choose a longer one.')).toBeOnTheScreen();
  expect(updatePassword).not.toHaveBeenCalled();
});

it('refuses when there is no session', async () => {
  jest.mocked(useSession).mockReturnValue({ session: null, loading: false });
  await render(<ChangePasswordScreen />);
  await submit('brand-new-1');
  expect(screen.getByText('Your session has expired. Please sign in again.')).toBeOnTheScreen();
  expect(updatePassword).not.toHaveBeenCalled();
});

it('shows a session the server rejects as expired', async () => {
  jest.mocked(updatePassword).mockRejectedValueOnce(new AuthFailure('session_not_found'));
  await render(<ChangePasswordScreen />);
  await submit('brand-new-1');
  expect(await screen.findByText('Your session has expired. Please sign in again.')).toBeOnTheScreen();
  expect(screen.queryByText('Your password has been changed.')).toBeNull();
});
