import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text, useColorScheme } from 'react-native';

import { FONT_ASSETS } from '@/theme/fonts';
import { readStoredAppearance } from '@/theme/appearanceStore';
import { ThemeProvider, resolveScheme, useTheme } from '@/theme/ThemeProvider';
import { fonts, palettes, type Palette } from '@/theme/tokens';
import { breakpointFor, galleryColumnsFor } from '@/theme/useLayout';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: jest.fn(() => 'light'),
}));

const deviceLooks = (value: 'light' | 'dark' | null) =>
  jest
    .mocked(useColorScheme as unknown as jest.Mock)
    .mockReturnValue(value);

/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('tokens', () => {
  it('give the light and dark looks the same names', () => {
    expect(Object.keys(palettes.light).sort()).toEqual(Object.keys(palettes.dark).sort());
  });

  // The pairs and targets of design report 5.2.
  const PAIRS: [keyof Palette, keyof Palette, number][] = [
    ['text', 'bg', 7],
    ['text', 'surface', 7],
    ['text2', 'bg', 4.5],
    ['text2', 'surface', 4.5],
    ['text3', 'bg', 4.5],
    ['text3', 'surface', 4.5],
    ['onPrimary', 'primary', 4.5],
    ['onPrimary', 'primaryHover', 4.5],
    ['onAlt', 'alt', 4.5],
    ['accent', 'bg', 4.5],
    ['accent', 'surface', 4.5],
    ['warnText', 'warnBg', 4.5],
    ['dangerText', 'dangerBg', 4.5],
    ['onDanger', 'dangerSolid', 4.5],
    ['okText', 'okBg', 4.5],
    ['borderStrong', 'bg', 3],
    ['borderStrong', 'surface', 3],
    ['primary', 'bg', 3],
  ];
  describe.each(['light', 'dark'] as const)('%s look', (scheme) => {
    it.each(PAIRS)('%s on %s reaches %s:1', (foreground, background, target) => {
      const palette = palettes[scheme];
      expect(contrast(palette[foreground], palette[background])).toBeGreaterThanOrEqual(target);
    });
  });
});

describe('fonts', () => {
  it('bundle every family the type tokens name', () => {
    expect(Object.keys(FONT_ASSETS).sort()).toEqual(Object.values(fonts).sort());
  });
});

describe('layout', () => {
  it('follows the breakpoints and gallery columns of the chart', () => {
    expect([390, 599, 600, 1023, 1024].map(breakpointFor)).toEqual([
      'compact',
      'compact',
      'medium',
      'medium',
      'expanded',
    ]);
    expect([390, 600, 799, 800, 1023, 1024, 1600].map(galleryColumnsFor)).toEqual([
      3, 4, 4, 5, 5, 6, 6,
    ]);
  });
});

describe('appearance', () => {
  beforeEach(() => localStorage.clear());
  afterAll(() => {
    localStorage.clear();
    deviceLooks('light');
  });

  function Probe() {
    const { scheme, appearance, setAppearance, colors } = useTheme();
    return (
      <>
        <Text testID="look">{`${appearance}:${scheme}:${colors.bg}`}</Text>
        {(['auto', 'light', 'dark'] as const).map((choice) => (
          <Pressable key={choice} accessibilityRole="button" accessibilityLabel={choice} onPress={() => setAppearance(choice)} />
        ))}
      </>
    );
  }
  const look = () => screen.getByTestId('look').props.children;

  it('resolves auto from the device and opens dark when the device does not say', () => {
    expect(resolveScheme('auto', 'light')).toBe('light');
    expect(resolveScheme('auto', 'dark')).toBe('dark');
    expect(resolveScheme('auto', null)).toBe('dark');
    expect(resolveScheme('auto', 'unspecified')).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it('follows the device by default', async () => {
    deviceLooks('light');
    await render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(look()).toBe(`auto:light:${palettes.light.bg}`);
  });

  it('keeps an override on the device and applies it on the next start', async () => {
    deviceLooks('light');
    const first = await render(<ThemeProvider><Probe /></ThemeProvider>);
    await fireEvent.press(screen.getByRole('button', { name: 'dark' }));
    expect(look()).toBe(`dark:dark:${palettes.dark.bg}`);
    expect(readStoredAppearance()).toBe('dark');
    await first.unmount();

    await render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(look()).toBe(`dark:dark:${palettes.dark.bg}`);
    await fireEvent.press(screen.getByRole('button', { name: 'auto' }));
    expect(look()).toBe(`auto:light:${palettes.light.bg}`);
  });

  it('ignores a stored value it does not know', async () => {
    localStorage.setItem('divevision.appearance', 'sepia');
    deviceLooks('dark');
    await render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(look()).toBe(`auto:dark:${palettes.dark.bg}`);
  });

  it('is dark outside a provider', async () => {
    function Bare() {
      return <Text testID="bare">{useTheme().scheme}</Text>;
    }
    await render(<Bare />);
    expect(screen.getByTestId('bare').props.children).toBe('dark');
  });
});
