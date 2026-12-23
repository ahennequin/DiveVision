import { View } from 'react-native';

import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

import { Button } from './Button';
import { Text } from './Text';

type Props = {
  /** The day, already formatted for the current language. */
  title: string;
  /** How many photos that day, already formatted ("12"). */
  count: string;
  /** In select mode: the "Select day" action. Its label is the visible text. */
  selectDay?: { label: string; onPress: () => void };
};

const makeStyles = () =>
  ({
    row: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: space[3],
      paddingTop: space[5],
      paddingBottom: space[2],
    },
    left: { flexDirection: 'row', alignItems: 'baseline', gap: space[3], flexShrink: 1 },
  }) satisfies StyleMap;

/** A gallery day: the day and its photo count, with "Select day" in select mode. */
export function DayHeading({ title, count, selectDay }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID="day-heading" style={styles.row} accessibilityRole="header">
      <View style={styles.left}>
        <Text variant="dayHeading">{title}</Text>
        <Text variant="meta" tone="text3">
          {count}
        </Text>
      </View>
      {selectDay ? (
        <Button
          label={selectDay.label}
          onPress={selectDay.onPress}
          variant="quiet"
          size="compact"
          fill={false}
        />
      ) : null}
    </View>
  );
}
