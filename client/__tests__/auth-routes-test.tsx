import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { RootNavigator } from '@/app/_layout';
import { useSession } from '@/lib/auth';

/*
 * The root navigator's guards: signed-out Users get `/sign-in` and `/sign-up` and never the
 * gallery; a signed-in User is redirected away from both (they are not in the stack at all).
 */

jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  const Stack = ({ children }: { children: ReactNode }) => children;
  Stack.Protected = ({ guard, children }: { guard: boolean; children: ReactNode }) =>
    guard ? children : null;
  Stack.Screen = ({ name }: { name: string }) => <Text>{`screen:${name}`}</Text>;
  return { Stack };
});
jest.mock('@/lib/auth', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/errorReporting', () => ({
  applyAccountChoice: jest.fn(() => () => {}),
  initErrorReporting: jest.fn(),
}));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(() => Promise.resolve()), hide: jest.fn() }));

it('offers both auth routes to a signed-out User, and not the gallery', async () => {
  jest.mocked(useSession).mockReturnValue({ session: null, loading: false });
  await render(<RootNavigator />);
  expect(screen.getByText('screen:sign-in')).toBeOnTheScreen();
  expect(screen.getByText('screen:sign-up')).toBeOnTheScreen();
  expect(screen.getByText('screen:forgot-password')).toBeOnTheScreen();
  expect(screen.queryByText('screen:(app)')).toBeNull();
});

it('keeps the reset-password route open to a signed-out User, for the expired-link state', async () => {
  jest.mocked(useSession).mockReturnValue({ session: null, loading: false });
  await render(<RootNavigator />);
  expect(screen.getByText('screen:reset-password')).toBeOnTheScreen();
});

it('keeps the reset-password route open to a signed-in User, since its link signs them in', async () => {
  jest.mocked(useSession).mockReturnValue({ session: { user: { id: 'u' } } as never, loading: false });
  await render(<RootNavigator />);
  expect(screen.getByText('screen:reset-password')).toBeOnTheScreen();
});

it.each([
  ['signed out', null],
  ['signed in', { user: { id: 'u' } }],
])('keeps the legal pages public (%s)', async (_label, session) => {
  jest.mocked(useSession).mockReturnValue({ session: session as never, loading: false });
  await render(<RootNavigator />);
  for (const page of ['privacy', 'terms', 'notice', 'credits']) {
    expect(screen.getByText(`screen:legal/${page}`)).toBeOnTheScreen();
  }
});

it('redirects a signed-in User away from both auth routes', async () => {
  jest.mocked(useSession).mockReturnValue({ session: { user: { id: 'u' } } as never, loading: false });
  await render(<RootNavigator />);
  expect(screen.queryByText('screen:sign-in')).toBeNull();
  expect(screen.queryByText('screen:sign-up')).toBeNull();
  expect(screen.queryByText('screen:forgot-password')).toBeNull();
  expect(screen.getByText('screen:(app)')).toBeOnTheScreen();
});

it.each([
  ['signed out', null, 'sign-in'],
  ['signed in', { user: { id: 'u' } }, '(app)'],
])('falls back to the right first screen when %s, not a legal page', async (_label, session, first) => {
  jest.mocked(useSession).mockReturnValue({ session: session as never, loading: false });
  await render(<RootNavigator />);
  const screens = screen.getAllByText(/^screen:/).map((node) => node.props.children);
  expect(screens[0]).toBe(`screen:${first}`);
});
