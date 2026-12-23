import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, Platform, Pressable } from 'react-native';

import { useThemedStyles, useTheme, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, sizes, space, states } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'alt' | 'ghost' | 'quiet' | 'danger' | 'dangerQuiet';
export type ButtonSize = 'default' | 'compact';

type Props = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  /** Replaces the label with a spinner and ignores presses. */
  busy?: boolean;
  /** Grow to the width of the parent (the default in a column); false hugs the label. */
  fill?: boolean;
  /** A Lucide icon before the label. */
  icon?: LucideIcon;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    base: {
      paddingHorizontal: space[5],
      borderRadius: radii.control,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      cursor: 'pointer',
    },
    primary: { backgroundColor: colors.primary },
    primaryHover: { backgroundColor: colors.primaryHover },
    alt: { backgroundColor: colors.alt },
    ghost: { borderWidth: borderWidths.hairline, borderColor: colors.borderStrong },
    quiet: { paddingHorizontal: space[2] },
    danger: { backgroundColor: colors.dangerSolid },
    dangerQuiet: { paddingHorizontal: space[2] },
    disabled: { opacity: states.disabledOpacity },
    pressed: { transform: [{ scale: states.pressedScale }] },
    hug: { alignSelf: 'flex-start' },
    afterIcon: { marginLeft: space[2] },
  }) satisfies StyleMap;

/** Label colours per variant, as `Text` tones. */
const LABEL_TONE = {
  primary: 'onPrimary',
  alt: 'onAlt',
  ghost: 'text',
  quiet: 'accent',
  danger: 'onDanger',
  dangerQuiet: 'dangerText',
} as const;

function minHeight(size: ButtonSize): number {
  if (size === 'compact') return sizes.button.compact;
  return Platform.OS === 'web' ? sizes.button.web : sizes.button.phone;
}

/** Design report 5.8: six variants; default, hover, pressed, focus, busy and disabled states. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'default',
  disabled,
  busy,
  fill = true,
  icon,
}: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing();
  const inactive = disabled || busy;
  const tone = LABEL_TONE[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      accessibilityLabel={label}
      disabled={inactive}
      onPress={onPress}
      {...focusProps}
      style={(state) => {
        // `hovered` exists on the web only.
        const hovered = (state as { hovered?: boolean }).hovered === true;
        return [
          styles.base,
          { minHeight: minHeight(size) },
          styles[variant],
          variant === 'primary' && (hovered || state.pressed) && !inactive && styles.primaryHover,
          fill ? null : styles.hug,
          state.pressed && !inactive && styles.pressed,
          inactive && !busy && styles.disabled,
          ringStyle,
        ];
      }}>
      {busy ? (
        <ActivityIndicator color={colors[tone]} />
      ) : (
        <>
          {icon ? <Icon icon={icon} color={tone} /> : null}
          <Text variant="bodyStrong" tone={tone} style={icon ? styles.afterIcon : null}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}
