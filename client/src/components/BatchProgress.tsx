import { View } from 'react-native';

import { radii, sizes, space } from '@/theme/tokens';
import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';

import { Button } from './Button';
import { Text } from './Text';

type Props = {
  /** "Uploading 2 of 5". */
  label: string;
  /** Photos sent so far, and in all. */
  done: number;
  total: number;
  cancelLabel: string;
  onCancel: () => void;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    box: { gap: space[2], flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] },
    track: {
      height: sizes.meter,
      borderRadius: radii.full,
      backgroundColor: colors.surface2,
      overflow: 'hidden',
    },
    fill: { height: '100%', backgroundColor: colors.primary },
  }) satisfies StyleMap;

/** What takes the place of Upload while a batch is sent: the count, a meter and Cancel. */
export function BatchProgress({ label, done, total, cancelLabel, onCancel }: Props) {
  const styles = useThemedStyles(makeStyles);
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Text variant="smallStrong" accessibilityLiveRegion="polite">
          {label}
        </Text>
        <Button label={cancelLabel} variant="quiet" fill={false} onPress={onCancel} />
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: total, now: done }}
        style={styles.track}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
    </View>
  );
}
