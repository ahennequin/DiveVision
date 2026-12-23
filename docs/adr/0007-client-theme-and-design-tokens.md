# The client draws from one typed tokens module and a small theme context

The "Deep" visual design (colours, type, spacing, radii, sizes, motion, in light and dark looks)
is implemented in the Expo client without a styling library.

- **Tokens.** `client/src/theme/tokens.ts` is the only place that holds a colour, font size,
  radius or spacing literal. `client/eslint.config.js` fails the lint on a hex or `rgb()` colour
  or a non-zero font size, radius, padding, margin or gap literal anywhere else under
  `client/src/`.
- **Theme.** `ThemeProvider` resolves the look from the device (`useColorScheme`) or from the
  User's Auto / Light / Dark choice, remembered on the device in `localStorage` like the language
  (`appearanceStore.ts`). Components call `useTheme()` and build their styles with
  `useThemedStyles(factory)`. Outside a provider the look is dark, the design's default.
- **Typefaces.** Instrument Sans and IBM Plex Mono from `@expo-google-fonts/*`, loaded with
  `expo-font` in the root layout (splash screen held until they load). Only the five weights the
  chart uses are required, so the web build ships five font files. Static weights stand in for the
  chart's variable "650": SemiBold (600).
- **Icons.** `lucide-react-native` on `react-native-svg`; the logo mark is drawn with the same SVG
  library. Licences ship in `client/assets/licenses/`.
- **Brand assets.** `client/assets/brand/*.svg` are the sources of the icon, adaptive icon, splash
  and favicon PNGs; `client/scripts/build-brand-assets.sh` renders them (needs `rsvg-convert`).

Alternatives considered: a styling library (NativeWind, Tamagui, Restyle), rejected because about
fifteen components do not justify another framework to learn and maintain; font files committed
and embedded with the `expo-font` config plugin, which loads faster on native and is worth
revisiting at the native release; `@expo/vector-icons` (Feather), rejected because the mark, the
upload ring and the comparison handle need SVG anyway.
