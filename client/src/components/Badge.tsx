import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

import { useTheme, useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { radii, space, type Palette } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

/** `neutral` is the dark chip; `retrying` and `failed` are the two tinted ones (design report 5.7). */
export type BadgeTone = 'neutral' | 'retrying' | 'failed';

type Props = {
  tone?: BadgeTone;
  icon?: LucideIcon;
  children: string;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    badge: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[1],
      paddingHorizontal: space[2],
      paddingVertical: space[1],
      borderRadius: radii.chip,
    },
    neutral: { backgroundColor: colors.chip },
    retrying: { backgroundColor: colors.badgeRetryingBg },
    failed: { backgroundColor: colors.badgeFailedBg },
  }) satisfies StyleMap;

const LABEL_COLOR: Record<BadgeTone, keyof Palette> = {
  neutral: 'onChip',
  retrying: 'badgeRetryingText',
  failed: 'badgeFailedText',
};

/** A small chip with a 12 px icon and an 11 px label, for the state of a photo. */
export function Badge({ tone = 'neutral', icon, children }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const color = LABEL_COLOR[tone];
  return (
    <View style={[styles.badge, styles[tone]]}>
      {icon ? <Icon icon={icon} size="badge" color={color} /> : null}
      <Text variant="badge" style={{ color: colors[color] }}>
        {children}
      </Text>
    </View>
  );
}
