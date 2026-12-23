/** A stand-in for `expo-router` in screen tests: `jest.mock('expo-router', () => mockExpoRouter)`. */
import type { ReactNode } from 'react';
import { Text } from 'react-native';

export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
};

export const mockSearchParams: Record<string, string> = {};

/** Whether the screen under test is the one shown; set `focused` to false to hide it. */
export const mockFocus = { focused: true };

export const mockExpoRouter = {
  Stack: Object.assign(({ children }: { children?: ReactNode }) => children ?? null, {
    Screen: () => null,
  }),
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockSearchParams,
  useIsFocused: () => mockFocus.focused,
  Link: ({ children }: { children: ReactNode }) => <Text>{children}</Text>,
};
