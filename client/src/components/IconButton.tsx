import type { LucideIcon } from 'lucide-react-native';
import { Pressable } from 'react-native';

import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { radii, sizes, states } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';

type Props = {
  icon: LucideIcon;
  /** The accessible name: an icon-only button always has one (design report 5.6). */
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

const makeStyles = () =>
  ({
    button: {
      width: sizes.iconButton,
      height: sizes.iconButton,
      borderRadius: radii.control,
      alignItems: 'center',
      justifyContent: 'center',
      cursor: 'pointer',
    },
    disabled: { opacity: states.disabledOpacity },
    pressed: { transform: [{ scale: states.pressedScale }] },
  }) satisfies StyleMap;

/** A 44 px icon button (Select, Account, Back, previous, next). */
export function IconButton({ icon, label, onPress, disabled }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.button,
        pressed ? styles.pressed : null,
        disabled ? styles.disabled : null,
        ringStyle,
      ]}>
      <Icon icon={icon} size="lg" />
    </Pressable>
  );
}
