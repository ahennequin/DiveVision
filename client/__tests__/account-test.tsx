import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/api/client';
import AccountScreen from '@/app/(app)/account';
import { signOut } from '@/lib/auth';
import { mockRouter } from '@/test-utils/mockRouter';
import { ThemeProvider } from '@/theme/ThemeProvider';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);

const mockApi = {
  uploadPhoto: jest.fn(),
  deletePhoto: jest.fn(),
  deleteAccount: jest.fn(),
  getQuota: jest.fn(),
};
const QUOTA = {
  photos_stored: 38,
  photos_limit: 50,
  uploads_today: 7,
  uploads_limit: 10,
  resets_at: '2026-12-24T00:00:00Z',
};

jest.mock('expo-constants', () => ({ expoConfig: { version: '1.2.3' } }));
jest.mock('@/lib/api', () => ({ getApi: () => mockApi }));
jest.mock('@/lib/auth', () => ({
  signOut: jest.fn(),
  useSession: () => ({ session: { user: { email: 'diver@example.com' } }, loading: false }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.getQuota.mockResolvedValue(QUOTA);
});

it('shows who is signed in and signs out', async () => {
  await render(<AccountScreen />);
  expect(screen.getByText('diver@example.com')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalled();
});

it('links to the four legal pages', async () => {
  await render(<AccountScreen />);
  for (const page of ['privacy', 'terms', 'notice', 'credits']) {
    expect(screen.getByTestId(`link:/legal/${page}`)).toBeOnTheScreen();
  }
});

it('deletes the account through the API, then signs out', async () => {
  mockApi.deleteAccount.mockResolvedValueOnce(undefined);
  await render(<AccountScreen />);

  await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
  expect(mockApi.deleteAccount).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Delete everything' }));

  expect(mockApi.deleteAccount).toHaveBeenCalled();
  expect(signOut).toHaveBeenCalled();
});

it('stays signed in when deletion fails', async () => {
  mockApi.deleteAccount.mockRejectedValueOnce(new ApiError(400));
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Delete everything' }));
  expect(await screen.findByText('The request was refused. Please try again.')).toBeOnTheScreen();
  expect(signOut).not.toHaveBeenCalled();
});

it('can back out of deleting the account', async () => {
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Delete my account' })).toBeOnTheScreen();
  expect(mockApi.deleteAccount).not.toHaveBeenCalled();
});

describe('usage', () => {
  it('shows the two meters with their numbers', async () => {
    await render(<AccountScreen />);
    expect(await screen.findByText('38 / 50')).toBeOnTheScreen();
    expect(screen.getByText('7 / 10')).toBeOnTheScreen();
    expect(screen.getByRole('progressbar', { name: 'Photos stored' })).toBeOnTheScreen();
  });

  it('is hidden when the usage route fails', async () => {
    mockApi.getQuota.mockRejectedValue(new ApiError(500));
    await render(<AccountScreen />);
    await waitFor(() => expect(mockApi.getQuota).toHaveBeenCalled());
    expect(screen.queryByText('Usage')).toBeNull();
    expect(screen.queryByText('38 / 50')).toBeNull();
  });
});

describe('deleting the account', () => {
  it('names the photo count and links to the photos to download first', async () => {
    await render(<AccountScreen />);
    await screen.findByText('38 / 50');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    expect(
      screen.getByText('Delete your account and your 38 photos? This cannot be undone.'),
    ).toBeOnTheScreen();
    expect(screen.getByText(/Download the photos you want to keep first/)).toBeOnTheScreen();
    expect(screen.getByTestId('link:/')).toBeOnTheScreen();
  });

  it('asks without a count when the usage route fails', async () => {
    mockApi.getQuota.mockRejectedValue(new ApiError(500));
    await render(<AccountScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
    expect(
      screen.getByText('Delete your account and all your photos? This cannot be undone.'),
    ).toBeOnTheScreen();
  });
});

it('opens the change password screen', async () => {
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/change-password');
});

it('links the feedback to an email to the contact address', async () => {
  await render(<AccountScreen />);
  expect(screen.getByTestId(/^link:mailto:divevision@alexandrehennequin\.com/)).toBeOnTheScreen();
});

it('shows the app version', async () => {
  await render(<AccountScreen />);
  expect(screen.getByText('DiveVision 1.2.3 · public beta')).toBeOnTheScreen();
});

it('switches and remembers the appearance', async () => {
  localStorage.clear();
  await render(
    <ThemeProvider>
      <AccountScreen />
    </ThemeProvider>,
  );
  expect(screen.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'Light' }));
  expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  expect(localStorage.getItem('divevision.appearance')).toBe('light');
  localStorage.clear();
});
