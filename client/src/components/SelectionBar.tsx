import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, sizes, space } from '@/theme/tokens';

import { Button } from './Button';
import { Text } from './Text';

type Props = {
  /** What is selected, already formatted ("3 photos selected"). */
  title: string;
  cancelLabel: string;
  onCancel: () => void;
  /** The Download button on the right; phones dock it at the bottom instead. */
  trailing?: ReactNode;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space[3],
      paddingHorizontal: space[4],
      backgroundColor: colors.bg,
      borderBottomWidth: borderWidths.hairline,
      borderBottomColor: colors.border,
    },
    title: { flex: 1 },
    trailing: { flexDirection: 'row', alignItems: 'center' },
  }) satisfies StyleMap;

/** Replaces the app bar in the gallery's select mode: Cancel, the count, and Download (UX-07). */
export function SelectionBar({ title, cancelLabel, onCancel, trailing }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { top } = useSafeAreaInsets();
  return (
    <View
      testID="selection-bar"
      style={[styles.bar, { height: sizes.appBarWeb + top, paddingTop: top }]}>
      <Button label={cancelLabel} onPress={onCancel} variant="quiet" size="compact" fill={false} />
      <Text variant="heading" numberOfLines={1} accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}
