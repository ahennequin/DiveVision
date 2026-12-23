import { View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { radii, sizes, space } from '@/theme/tokens';

import { Text } from './Text';

/** From this share of the limit the meter turns orange (UX-11); at the limit it is red. */
export const METER_WARN_RATIO = 0.8;

type Props = {
  label: string;
  used: number;
  limit: number;
  /** A line under the meter, e.g. when the count resets. */
  caption?: string;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    box: { gap: space[2] },
    top: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
    track: {
      height: sizes.meter,
      borderRadius: radii.full,
      backgroundColor: colors.surface2,
      overflow: 'hidden',
    },
    fill: { height: '100%', backgroundColor: colors.primary },
    fillWarn: { backgroundColor: colors.warnText },
    fillFull: { backgroundColor: colors.dangerSolid },
  }) satisfies StyleMap;

/** A used / limit count with a bar: teal, orange from 80 %, red at the limit. */
export function UsageMeter({ label, used, limit, caption }: Props) {
  const styles = useThemedStyles(makeStyles);
  const ratio = limit > 0 ? Math.min(used / limit, 1) : 0;
  const full = limit > 0 && used >= limit;
  return (
    <View style={styles.box}>
      <View style={styles.top}>
        <Text>{label}</Text>
        <Text variant="bodyStrong">{`${used} / ${limit}`}</Text>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: limit, now: Math.min(used, limit) }}
        // react-native-web ignores `accessibilityValue`; without these the web build never
        // exposes the count.
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        style={styles.track}>
        <View
          style={[
            styles.fill,
            full ? styles.fillFull : ratio >= METER_WARN_RATIO ? styles.fillWarn : null,
            { width: `${Math.round(ratio * 100)}%` },
          ]}
        />
      </View>
      {caption ? (
        <Text variant="caption" tone="text3">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}
