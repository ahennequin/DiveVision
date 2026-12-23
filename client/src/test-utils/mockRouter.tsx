/** A stand-in for `expo-router` in screen tests: `jest.mock('expo-router', () => mockExpoRouter)`. */
import type { ReactNode } from "react";
import { Text } from "react-native";

export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
};

export const mockSearchParams: Record<string, string> = {};

/** Whether the screen under test is the one shown; set `focused` to false to hide it. */
export const mockFocus = { focused: true };

/** The stand-in for `Stack.Screen`; its last call holds the options the screen last set. */
export const mockStackScreen = jest.fn((_props: { options?: Record<string, unknown> }) => null);

/** Whether the last `Stack.Screen` rendered left the stack header shown (the default). */
export const mockHeaderShown = () =>
  mockStackScreen.mock.calls.at(-1)?.[0].options?.headerShown !== false;

export const mockExpoRouter = {
  Stack: Object.assign(({ children }: { children?: ReactNode }) => children ?? null, {
    Screen: mockStackScreen,
  }),
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockSearchParams,
  useIsFocused: () => mockFocus.focused,
  // Renders what the screen puts in the top bar, so tests can see and press it.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => ReactNode } }) => (
      <>{options?.headerRight?.()}</>
    ),
  },
  Link: ({ children }: { children: ReactNode }) => <Text>{children}</Text>,
};
