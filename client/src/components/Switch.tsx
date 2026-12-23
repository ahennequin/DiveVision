import { Pressable, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { radii, sizes, space, states } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Text } from './Text';

type Props = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** The text beside the switch; it is also the accessible name. */
  label: string;
  disabled?: boolean;
};

const TRACK_PADDING = (sizes.switch.height - sizes.switch.knob) / 2;

const makeStyles = ({ colors }: Theme) =>
  ({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space[3],
      minHeight: sizes.minTarget,
      cursor: 'pointer',
    },
    label: { flex: 1 },
    track: {
      width: sizes.switch.width,
      height: sizes.switch.height,
      borderRadius: radii.full,
      backgroundColor: colors.surface2,
      justifyContent: 'center',
      paddingHorizontal: TRACK_PADDING,
    },
    trackOn: { backgroundColor: colors.primary },
    knob: {
      width: sizes.switch.knob,
      height: sizes.switch.knob,
      borderRadius: radii.full,
      backgroundColor: colors.text2,
    },
    knobOn: { alignSelf: 'flex-end', backgroundColor: colors.onPrimary },
    disabled: { opacity: states.disabledOpacity },
  }) satisfies StyleMap;

/** A labelled on/off switch, e.g. for error reports (design report 5.8). */
export function Switch({ value, onValueChange, label, disabled }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      {...focusProps}
      style={[styles.row, disabled ? styles.disabled : null, ringStyle]}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.track, value ? styles.trackOn : null]}>
        <View style={[styles.knob, value ? styles.knobOn : null]} />
      </View>
    </Pressable>
  );
}
