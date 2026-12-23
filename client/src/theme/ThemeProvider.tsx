import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import {
  readStoredAppearance,
  writeStoredAppearance,
  type Appearance,
} from './appearanceStore';
import { palettes, type Palette, type Scheme } from './tokens';

export type Theme = {
  /** The look in use: "light" or "dark". */
  scheme: Scheme;
  colors: Palette;
  /** What the User chose: follow the device ("auto") or force a look. */
  appearance: Appearance;
  setAppearance: (appearance: Appearance) => void;
};

/** Dark when the device does not say: Deep opens dark (design report, section 3). */
export function resolveScheme(appearance: Appearance, device: string | null | undefined): Scheme {
  if (appearance === 'light' || appearance === 'dark') return appearance;
  return device === 'light' ? 'light' : 'dark';
}

const ThemeContext = createContext<Theme>({
  scheme: 'dark',
  colors: palettes.dark,
  appearance: 'auto',
  setAppearance: () => {},
});

type Props = {
  children: ReactNode;
  /** Starting choice; tests use it to render in a given look. Default: the one stored on the device. */
  initialAppearance?: Appearance;
};

/** Provides the colours of the current look, chosen from the device setting or the User's override. */
export function ThemeProvider({ children, initialAppearance }: Props) {
  const device = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>(
    () => initialAppearance ?? readStoredAppearance(),
  );
  const setAppearance = useCallback((next: Appearance) => {
    setAppearanceState(next);
    writeStoredAppearance(next);
  }, []);
  const scheme = resolveScheme(appearance, device);
  const theme = useMemo<Theme>(
    () => ({ scheme, colors: palettes[scheme], appearance, setAppearance }),
    [scheme, appearance, setAppearance],
  );
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/** The shape of a themed style factory's result: write `({ ... }) satisfies StyleMap`. */
export type StyleMap = Record<string, ViewStyle | TextStyle | ImageStyle>;

/**
 * Styles that depend on the look: `factory` must be a module-level function so the sheet is
 * rebuilt only when the look changes.
 */
export function useThemedStyles<T extends StyleSheet.NamedStyles<T>>(
  factory: (theme: Theme) => T,
): T {
  const theme = useTheme();
  return useMemo(() => StyleSheet.create(factory(theme)), [factory, theme]);
}
