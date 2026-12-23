import * as Sentry from '@sentry/react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import AccountScreen from '@/app/(app)/account';
import { AppErrorBoundary } from '@/components/CrashScreen';
import {
  ACCOUNT_KEY,
  DEVICE_KEY,
  applyAccountChoice,
  initErrorReporting,
  reportsEnabled,
  scrubEvent,
  setReportsEnabled,
} from '@/lib/errorReporting';

import { mockRouter } from '@/test-utils/mockRouter';

const mockUpdateUser = jest.fn();
jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ auth: { updateUser: mockUpdateUser } }),
}));
jest.mock('@/lib/auth', () => ({
  signOut: jest.fn(),
  useSession: () => ({ session: { user: { email: 'diver@example.com' } }, loading: false }),
}));
jest.mock('@/lib/api', () => ({ getApi: () => ({}) }));

const DSN = 'https://publickey@o0.ingest.de.sentry.io/1';

/** Starts the real SDK with a transport that records every envelope instead of sending it. */
function startWithFakeTransport(dsn = DSN) {
  const sent: string[] = [];
  const started = initErrorReporting(dsn, {
    transport: () => ({
      send: async (envelope) => {
        sent.push(JSON.stringify(envelope));
        return {};
      },
      flush: async () => true,
    }),
    // Native modules do not exist under Jest.
    autoInitializeNativeSdk: false,
    enableNative: false,
  });
  return { sent, started };
}

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  setReportsEnabled(true);
});
afterEach(async () => {
  await Sentry.close();
});

describe('what leaves the device', () => {
  const secrets = [
    'diver@example.com',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln',
    '3f2b8c1e-1111-4222-8333-944455556666',
    'https://project.supabase.co/storage/v1/object/sign/images/a.jpg?token=SECRET',
    'https://divevision.example/#access_token=SECRET',
  ];

  it('carries no identity, URL, token or breadcrumb', async () => {
    const { sent, started } = startWithFakeTransport();
    expect(started).toBe(true);
    Sentry.setUser({ id: '3f2b8c1e-1111-4222-8333-944455556666', email: 'diver@example.com' });
    Sentry.addBreadcrumb({ message: 'GET https://project.supabase.co/rest/v1/photos?user_id=eq.1' });
    Sentry.captureException(
      new Error(`Failed for ${secrets[0]} with ${secrets[1]} at ${secrets[3]} (${secrets[4]}) ${secrets[2]}`),
    );
    await Sentry.flush();

    expect(sent).toHaveLength(1);
    for (const secret of secrets) expect(sent[0]).not.toContain(secret);
    expect(sent[0]).not.toContain('SECRET');
    expect(sent[0]).not.toContain('"user"');
    expect(sent[0]).not.toContain('breadcrumbs');
    expect(sent[0]).toContain('Failed for [email]');
  });

  it('is not sent when the switch is off', async () => {
    const { sent } = startWithFakeTransport();
    setReportsEnabled(false);
    Sentry.captureException(new Error('boom'));
    await Sentry.flush();
    expect(sent).toHaveLength(0);

    setReportsEnabled(true);
    Sentry.captureException(new Error('boom'));
    await Sentry.flush();
    expect(sent).toHaveLength(1);
  });

  it('sends no envelope of any kind while the switch is off, nor reports of the dropped events later', async () => {
    setReportsEnabled(false);
    const { sent } = startWithFakeTransport();
    Sentry.captureException(new Error('boom'));
    Sentry.captureMessage('hello');
    await Sentry.flush();
    expect(sent).toHaveLength(0);

    setReportsEnabled(true);
    Sentry.captureException(new Error('later'));
    await Sentry.flush();
    await Sentry.close();
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain('"type":"session"');
    expect(sent[0]).not.toContain('"type":"client_report"');
    expect(sent[0]).not.toContain('discarded_events');
  });

  it('is not sent, and Sentry is not started, without a DSN', async () => {
    const { sent, started } = startWithFakeTransport('');
    expect(started).toBe(false);
    Sentry.captureException(new Error('boom'));
    await Sentry.flush();
    expect(sent).toHaveLength(0);
  });

  it('keeps the file of a stack frame but not its query string or local variables', () => {
    const event = scrubEvent({
      exception: {
        values: [
          {
            type: 'Error',
            value: 'x',
            stacktrace: {
              frames: [
                { filename: 'https://app.example/_expo/main.js?token=SECRET', vars: { t: 'SECRET' } },
              ],
            },
          },
        ],
      },
      user: { id: '1' },
      request: { url: 'https://app.example/#access_token=SECRET' },
      transaction: 'https://app.example/photos/1',
    });
    const text = JSON.stringify(event);
    expect(text).not.toContain('SECRET');
    expect(text).toContain('https://app.example/_expo/main.js');
    expect(event.user).toBeUndefined();
    expect(event.request).toBeUndefined();
  });
});

describe('the choice', () => {
  it('is on by default and remembered on the device', () => {
    expect(initErrorReporting('')).toBe(false);
    expect(reportsEnabled()).toBe(true);
    setReportsEnabled(false);
    expect(localStorage.getItem(DEVICE_KEY)).toBe('off');
    initErrorReporting('');
    expect(reportsEnabled()).toBe(false);
  });

  it("follows the account's value once signed in, and ignores a missing one", () => {
    applyAccountChoice({ [ACCOUNT_KEY]: false });
    expect(reportsEnabled()).toBe(false);
    applyAccountChoice({});
    expect(reportsEnabled()).toBe(false);
    applyAccountChoice({ [ACCOUNT_KEY]: true });
    expect(reportsEnabled()).toBe(true);
  });
});

describe('the Account switch', () => {
  it('saves the choice in auth metadata and applies it', async () => {
    mockUpdateUser.mockResolvedValue({ error: null });
    await render(<AccountScreen />);
    const toggle = screen.getByRole('switch', { name: 'Send anonymous error reports' });
    expect(toggle).toBeChecked();
    await act(async () => {
      await fireEvent.press(toggle);
    });
    expect(mockUpdateUser).toHaveBeenCalledWith({ data: { [ACCOUNT_KEY]: false } });
    expect(await screen.findByRole('switch', { name: 'Send anonymous error reports' })).not.toBeChecked();
    expect(reportsEnabled()).toBe(false);
  });

  it('keeps the old choice and says so when saving fails', async () => {
    mockUpdateUser.mockResolvedValue({ error: new Error('offline') });
    await render(<AccountScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByRole('switch', { name: 'Send anonymous error reports' }));
    });
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    expect(reportsEnabled()).toBe(true);
    expect(screen.getByRole('switch', { name: 'Send anonymous error reports' })).toBeChecked();
  });
});

describe('the error boundary', () => {
  it('shows the crash screen when a screen throws while rendering, and tries again on Reload', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    function Broken() {
      if (broken) throw new Error('render failed');
      return <Text>fine</Text>;
    }
    await render(
      <AppErrorBoundary>
        <Broken />
      </AppErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.getByText('Your photos are safe', { exact: false })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to my photos' })).toBeOnTheScreen();

    broken = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Reload' }));
    expect(screen.getByText('fine')).toBeOnTheScreen();
  });

  it('goes back to the gallery from Back to my photos', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    function Broken(): never {
      throw new Error('render failed');
    }
    await render(
      <AppErrorBoundary>
        <Broken />
      </AppErrorBoundary>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Back to my photos' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
