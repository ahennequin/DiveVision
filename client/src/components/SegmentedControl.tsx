import { Pressable, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Text } from './Text';

export type Segment<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for screen readers. */
  label: string;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    group: {
      flexDirection: 'row',
      padding: space[1],
      gap: space[1],
      borderRadius: radii.control,
      borderWidth: borderWidths.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surface2,
    },
    segment: {
      flex: 1,
      minHeight: sizes.button.compact,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.chip,
      cursor: 'pointer',
    },
    selected: { backgroundColor: colors.primary },
  }) satisfies StyleMap;

function SegmentButton({
  label,
  selected,
  onPress,
  styles,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      {...focusProps}
      style={[styles.segment, selected ? styles.selected : null, ringStyle]}>
      <Text variant="bodyStrong" tone={selected ? 'onPrimary' : 'text2'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Pick one of a few options, e.g. Auto / Light / Dark (design report 5.8). */
export function SegmentedControl<T extends string>({ segments, value, onChange, label }: Props<T>) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {segments.map((segment) => (
        <SegmentButton
          key={segment.value}
          label={segment.label}
          selected={segment.value === value}
          onPress={() => onChange(segment.value)}
          styles={styles}
        />
      ))}
    </View>
  );
}
