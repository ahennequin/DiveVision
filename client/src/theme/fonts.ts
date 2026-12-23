import { useFonts } from 'expo-font';

import { fonts } from './tokens';

/*
 * The two typefaces, bundled from the `@expo-google-fonts` packages (SIL Open Font Licence 1.1,
 * see `assets/licenses/`). Only the weights the chart uses are required, so the web build ships
 * five files rather than every weight of both families.
 */
export const FONT_ASSETS: Record<(typeof fonts)[keyof typeof fonts], number> = {
  [fonts.sans]: require('@expo-google-fonts/instrument-sans/400Regular/InstrumentSans_400Regular.ttf'),
  [fonts.sansSemibold]: require('@expo-google-fonts/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'),
  [fonts.sansBold]: require('@expo-google-fonts/instrument-sans/700Bold/InstrumentSans_700Bold.ttf'),
  [fonts.mono]: require('@expo-google-fonts/ibm-plex-mono/400Regular/IBMPlexMono_400Regular.ttf'),
  [fonts.monoMedium]: require('@expo-google-fonts/ibm-plex-mono/500Medium/IBMPlexMono_500Medium.ttf'),
};

/** `[ready]`: true once the fonts loaded, or failed (the system font then stands in). */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(FONT_ASSETS);
  return loaded || error !== null;
}
