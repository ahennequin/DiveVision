import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The text beside the box; it is also the accessible name. */
  label: string;
  disabled?: boolean;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
      minHeight: sizes.minTarget,
      cursor: 'pointer',
    },
    box: {
      width: sizes.checkbox,
      height: sizes.checkbox,
      borderRadius: radii.chip,
      borderWidth: borderWidths.hairline,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
    label: { flex: 1 },
  }) satisfies StyleMap;

/** The consent checkbox (design report 5.8). */
export function Checkbox({ checked, onChange, label, disabled }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: !!disabled }}
      // react-native-web ignores `accessibilityState`; without this the web build never
      // exposes whether the box is ticked.
      aria-checked={checked}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      {...focusProps}
      style={[styles.row, ringStyle]}>
      <View style={[styles.box, checked ? styles.boxChecked : null]}>
        {checked ? <Icon icon={Check} size="sm" color="onPrimary" /> : null}
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}
