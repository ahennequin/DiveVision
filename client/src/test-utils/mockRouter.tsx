/** A stand-in for `expo-router` in screen tests: `jest.mock('expo-router', () => mockExpoRouter)`. */
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { Text } from 'react-native';

type ScreenOptions = { headerRight?: () => ReactNode } & Record<string, unknown>;

export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  setParams: jest.fn(),
};

export const mockSearchParams: Record<string, string> = {};

/** Whether the screen under test is the one shown; set `focused` to false to hide it. */
export const mockFocus = { focused: true };

/**
 * The top bar's options, applied the way expo-router's `Stack.Screen` applies them: merged into
 * what earlier screens set, empty options ignored, nothing cleared when the element goes away.
 */
let topBarOptions: ScreenOptions = {};
const topBarListeners = new Set<() => void>();
export const mockTopBar = {
  reset: () => {
    topBarOptions = {};
  },
};

/** Renders what the screen put in the top bar, so tests can see and press it. */
export function MockTopBar() {
  const options = useSyncExternalStore(
    (listener) => {
      topBarListeners.add(listener);
      return () => topBarListeners.delete(listener);
    },
    () => topBarOptions,
  );
  return <>{options.headerRight?.()}</>;
}

function MockScreen({ options }: { options?: ScreenOptions }) {
  useLayoutEffect(() => {
    if (options && Object.keys(options).length) {
      topBarOptions = { ...topBarOptions, ...options };
      topBarListeners.forEach((listener) => listener());
    }
  }, [options]);
  return null;
}

/** The stand-in for `Stack.Screen`; its last call holds the options the screen last set. */
export const mockStackScreen = jest.fn(MockScreen);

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
  /** Renders the children; the target is its test id, `link:<href>`, so tests can find it. */
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <Text accessibilityRole="link" testID={`link:${href}`}>
      {children}
    </Text>
  ),
};
