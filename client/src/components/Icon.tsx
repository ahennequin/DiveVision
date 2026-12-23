import type { LucideIcon } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { sizes, type Palette } from '@/theme/tokens';

type Props = {
  icon: LucideIcon;
  size?: keyof typeof sizes.icon;
  /** A colour of the current look; `text` by default. */
  color?: keyof Palette;
};

/**
 * A Lucide icon (outline, 1.75 px stroke, round ends; design report 5.6). Decorative: the control
 * or text around it carries the accessible name.
 */
export function Icon({ icon: Glyph, size = 'md', color = 'text' }: Props) {
  const { colors } = useTheme();
  return (
    <Glyph
      size={sizes.icon[size]}
      strokeWidth={sizes.iconStroke}
      color={colors[color]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
