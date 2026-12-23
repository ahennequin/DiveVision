import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, type StyleProp } from 'react-native';

import { ThemeProvider } from '@/theme/ThemeProvider';
import { palettes, type Scheme } from '@/theme/tokens';

export const SCHEMES: Scheme[] = ['light', 'dark'];

/** Renders `ui` in the given look, the way the root layout does for a device in that look. */
export function renderIn(scheme: Scheme, ui: ReactElement) {
  return render(<ThemeProvider initialAppearance={scheme}>{ui}</ThemeProvider>);
}

/** The palette a component should be drawn with in `scheme`. */
export const colorsOf = (scheme: Scheme) => palettes[scheme];

export const flat = (style: StyleProp<object>) => StyleSheet.flatten(style) as Record<string, unknown>;
