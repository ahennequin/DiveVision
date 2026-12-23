/*
 * The one place where colours, type, spacing, radii, sizes and motion are written down: the
 * "Deep" chart (design report, section 5). Nothing else under `src/` may hold a colour, font size,
 * radius or spacing literal; `eslint.config.js` fails the lint on one. Components read these
 * through `useTheme()` (see `ThemeProvider.tsx`).
 */
import type { TextStyle } from 'react-native';

/** 5.1: the same names in both looks. */
export type Palette = {
  /** Page background. */
  bg: string;
  /** Cards, fields, sheets. */
  surface: string;
  /** Hover, inset, progress track. */
  surface2: string;
  /** Behind photos: the same near-black in both looks. */
  well: string;
  /** Hairlines, card edges. */
  border: string;
  /** Field outlines. */
  borderStrong: string;
  text: string;
  text2: string;
  /** Captions, hints, meta labels. */
  text3: string;
  /** Main action, focus ring. */
  primary: string;
  primaryHover: string;
  onPrimary: string;
  /** Second filled button. */
  alt: string;
  onAlt: string;
  /** Links, selection. */
  accent: string;
  warnBg: string;
  warnBorder: string;
  warnText: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;
  /** Delete button. */
  dangerSolid: string;
  onDanger: string;
  okBg: string;
  okText: string;
  /** Logo and the comparison-handle ring only. */
  brandWarm: string;
  /** Logo only. */
  brandCool: string;
  /** Dark chip over a photo (tags, badges) and its text; identical in both looks (5.1). */
  chip: string;
  onChip: string;
  /** Badge on a photo: Retrying and Failed (5.7). */
  badgeRetryingBg: string;
  badgeRetryingText: string;
  badgeFailedBg: string;
  badgeFailedText: string;
  /** The comparison line and handle (5.7). */
  handle: string;
};

const shared = {
  well: '#03080D',
  onDanger: '#FFFFFF',
  chip: 'rgba(3, 8, 13, 0.78)',
  onChip: '#FFFFFF',
  badgeRetryingBg: '#6B4208',
  badgeRetryingText: '#FFE2B0',
  badgeFailedBg: '#7D1F1C',
  badgeFailedText: '#FFD9D4',
  handle: '#FFFFFF',
} as const;

export const palettes = {
  dark: {
    ...shared,
    bg: '#071018',
    surface: '#0E1A24',
    surface2: '#172633',
    border: '#213241',
    borderStrong: '#5A7286',
    text: '#EAF3F7',
    text2: '#A6B8C4',
    text3: '#8195A3',
    primary: '#4FD8C8',
    primaryHover: '#7BE5D9',
    onPrimary: '#03211E',
    alt: '#27404F',
    onAlt: '#EAF3F7',
    accent: '#4FD8C8',
    warnBg: '#2B1F0C',
    warnBorder: '#7A581E',
    warnText: '#FFCB7D',
    dangerBg: '#2E1315',
    dangerBorder: '#863236',
    dangerText: '#FFA8A0',
    dangerSolid: '#C9353A',
    okBg: '#0D2519',
    okText: '#7FE0A8',
    brandWarm: '#FF6F4D',
    brandCool: '#2F8F9D',
  },
  light: {
    ...shared,
    bg: '#F5F8F9',
    surface: '#FFFFFF',
    surface2: '#EAF0F2',
    border: '#D9E2E7',
    borderStrong: '#7E909C',
    text: '#0A1820',
    text2: '#445661',
    text3: '#5F717C',
    primary: '#0A756E',
    primaryHover: '#085F59',
    onPrimary: '#FFFFFF',
    alt: '#0E2230',
    onAlt: '#FFFFFF',
    accent: '#0A756E',
    warnBg: '#FFF0D9',
    warnBorder: '#E9B162',
    warnText: '#754000',
    dangerBg: '#FDE8E5',
    dangerBorder: '#E99B92',
    dangerText: '#8F1D17',
    dangerSolid: '#C42B21',
    okBg: '#E1F5E9',
    okText: '#14653A',
    brandWarm: '#F0532D',
    brandCool: '#1E7F8C',
  },
} as const satisfies Record<'light' | 'dark', Palette>;

export type Scheme = keyof typeof palettes;

/** 5.4. Static weights of the two Google families (the "650" of the chart is SemiBold, 600). */
export const fonts = {
  sans: 'InstrumentSans_400Regular',
  sansSemibold: 'InstrumentSans_600SemiBold',
  sansBold: 'InstrumentSans_700Bold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
} as const;

const em = (size: number, tracking: number) => Math.round(size * tracking * 1000) / 1000;

export type TextVariant =
  | 'display'
  | 'displayWeb'
  | 'title'
  | 'heading'
  | 'dayHeading'
  | 'body'
  | 'bodyStrong'
  | 'small'
  | 'smallStrong'
  | 'caption'
  | 'badge'
  | 'meta';

/** 5.4: size / line height, face and tracking per role. Colour is applied by the component. */
export const textStyles: Record<TextVariant, TextStyle> = {
  display: { fontFamily: fonts.sansSemibold, fontSize: 32, lineHeight: 36, letterSpacing: em(32, -0.022) },
  displayWeb: { fontFamily: fonts.sansSemibold, fontSize: 46, lineHeight: 52, letterSpacing: em(46, -0.022) },
  title: { fontFamily: fonts.sansSemibold, fontSize: 24, lineHeight: 29, letterSpacing: em(24, -0.022) },
  heading: { fontFamily: fonts.sansSemibold, fontSize: 19, lineHeight: 25, letterSpacing: em(19, -0.022) },
  /** Day headings are 18 px (5.4). */
  dayHeading: { fontFamily: fonts.sansSemibold, fontSize: 18, lineHeight: 24, letterSpacing: em(18, -0.022) },
  body: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.sansSemibold, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20 },
  /** Notice titles. */
  smallStrong: { fontFamily: fonts.sansSemibold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18 },
  /** The 11 px label of a badge on a photo (5.7). */
  badge: { fontFamily: fonts.sansSemibold, fontSize: 11, lineHeight: 14 },
  meta: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: em(11, 0.08),
    textTransform: 'uppercase',
  },
};

/** The wordmark (5.3): "Dive" bold, "Vision" regular, -0.025em. */
export const wordmark = {
  size: 20,
  lineHeight: 24,
  tracking: em(20, -0.025),
  /** Compact form beside the beta tag. */
  betaGap: 8,
} as const;

/** The beta tag (5.3): IBM Plex Mono 10 px, uppercase, +0.1em, 1 px outline, 5 px radius. */
export const betaTag = {
  fontSize: 10,
  lineHeight: 12,
  tracking: em(10, 0.1),
  radius: 5,
  paddingX: 5,
  paddingY: 2,
} as const;

/** 5.5, 4-point spacing; the key is the number of 4 px steps. */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

/** 5.5. `tile` is 6 on the web, see `tileRadius`. */
export const radii = {
  tile: 3,
  tileWeb: 6,
  chip: 6,
  control: 10,
  card: 14,
  sheet: 20,
  full: 999,
} as const;

export const borderWidths = {
  hairline: 1,
  ring: 2,
  selected: 3,
} as const;

/** 5.5 control, bar and component sizes. */
export const sizes = {
  button: { phone: 48, web: 44, compact: 40 },
  iconButton: 44,
  field: 50,
  switch: { width: 46, height: 28, knob: 22 },
  checkbox: 22,
  appBar: 60,
  appBarWeb: 68,
  dockPaddingY: 10,
  dockPaddingX: 16,
  rowMin: 54,
  meter: 6,
  handle: 44,
  comparisonLine: 2,
  progressRing: 28,
  /** Icon sizes (5.6) and stroke. */
  icon: { sm: 16, md: 20, lg: 24, badge: 12 },
  iconStroke: 1.75,
  mark: { sm: 16, md: 24, lg: 32 },
  /** Page widths (5.5). */
  page: { content: 1120, form: 480, legal: 680, panel: 360, wide: 752 },
  /** Tap target floor for small controls. */
  minTarget: 44,
  pill: 2,
} as const;

/** 5.5: compact under 600 px, medium 600 to 1023, expanded from 1024. */
export const breakpoints = { medium: 600, expanded: 1024 } as const;
export type Breakpoint = 'compact' | 'medium' | 'expanded';

export const layout = {
  /** Side margins by breakpoint. */
  margin: { compact: 16, medium: 24, expanded: 32 },
  /** Gallery gaps by breakpoint. */
  galleryGap: { compact: 3, medium: 3, expanded: 8 },
  /** Gallery columns by width: 3 under 600 px, 4 to 5 from 600, 6 from 1024. */
  galleryColumns: { compact: 3, mediumNarrow: 4, medium: 5, expanded: 6 },
  /** Width at which the medium layout goes from 4 to 5 columns. */
  mediumWide: 800,
} as const;

/** 5.5 elevation. Dark look: no card shadow. */
export const shadows = {
  card: '0 1px 2px rgba(3, 8, 13, 0.10)',
  popup: '0 12px 32px rgba(3, 8, 13, 0.28)',
  handle: '0 4px 14px rgba(3, 8, 13, 0.45)',
} as const;

/** 5.1: disabled controls, and the photo treatments of waiting and failed tiles. */
export const states = {
  disabledOpacity: 0.45,
  waitingBrightness: 0.5,
  waitingSaturation: 0.75,
  failedBrightness: 0.55,
  pressedScale: 0.985,
  /** The shimmer band's opacity range. */
  shimmerOpacity: 0.12,
} as const;

/** 5.9 motion. */
export const motion = {
  press: 120,
  state: 200,
  enter: 320,
  sweep: 2400,
  reveal: 1500,
  shimmer: 1600,
  statePx: 4,
  enterPx: 8,
  easing: [0.2, 0, 0, 1],
  revealEasing: [0.16, 1, 0.3, 1],
} as const;

/** 5.5 focus: 2 px `primary` outline, 2 px offset. */
export const focusRing = { width: 2, offset: 2 } as const;

export type Tokens = {
  scheme: Scheme;
  colors: Palette;
};

export const logoSvg = {
  /** 5.3: the split lens on a 32 px grid. The colours come from the palette. */
  viewBox: '0 0 32 32',
  left: 'M16 3a13 13 0 0 0 0 26z',
  right: 'M16 3a13 13 0 0 1 0 26z',
  line: { x: 14.9, y: 0.5, width: 2.2, height: 31, rx: 1.1 },
  knob: { cx: 16, cy: 16, r: 3.6 },
} as const;
