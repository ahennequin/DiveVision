import type { LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

export type Segment<T extends string> = {
  value: T;
  /** The accessible name, and the visible text when there is no `icon`. */
  label: string;
  icon?: LucideIcon;
};

type Props<T extends string> = {
  segments: readonly Segment<T>[];
  value: T;
  onValueChange: (value: T) => void;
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
      minHeight: sizes.minTarget - space[2],
      minWidth: sizes.minTarget,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space[3],
      borderRadius: radii.control - space[1],
      cursor: 'pointer',
    },
    selected: { backgroundColor: colors.surface },
  }) satisfies StyleMap;

/** Two to four exclusive choices side by side, one selected (the appearance control, UX-09). */
export function SegmentedControl<T extends string>({ segments, value, onValueChange, label }: Props<T>) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {segments.map((segment) => (
        <Item
          key={segment.value}
          segment={segment}
          selected={segment.value === value}
          onPress={() => onValueChange(segment.value)}
          styles={styles}
        />
      ))}
    </View>
  );
}

function Item<T extends string>({
  segment,
  selected,
  onPress,
  styles,
}: {
  segment: Segment<T>;
  selected: boolean;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={segment.label}
      accessibilityState={{ checked: selected }}
      // react-native-web ignores `accessibilityState`; without this the web build never
      // exposes which segment is selected.
      aria-checked={selected}
      onPress={onPress}
      {...focusProps}
      style={[styles.segment, selected ? styles.selected : null, ringStyle]}>
      {segment.icon ? (
        <Icon icon={segment.icon} size="sm" color={selected ? 'text' : 'text2'} />
      ) : (
        <Text variant="smallStrong" tone={selected ? 'text' : 'text2'}>
          {segment.label}
        </Text>
      )}
    </Pressable>
  );
}
