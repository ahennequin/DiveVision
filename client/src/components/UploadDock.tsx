import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, sizes, space } from '@/theme/tokens';

import { Text } from './Text';

type Props = {
  /** The main button (Upload, Download N photos, Cancel) and anything beside it. */
  children: ReactNode;
  /** A line above the button: the near-limit line, or a limit notice. */
  notice?: ReactNode;
  /** A caption under the button ("One photo or several at once"). */
  hint?: string;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    dock: {
      gap: space[2],
      paddingHorizontal: sizes.dockPaddingX,
      paddingTop: sizes.dockPaddingY,
      backgroundColor: colors.bg,
      borderTopWidth: borderWidths.hairline,
      borderTopColor: colors.border,
    },
    hint: { textAlign: 'center' },
  }) satisfies StyleMap;

/** The bar at the bottom of the phone gallery that holds Upload and what concerns it. */
export function UploadDock({ children, notice, hint }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.dock, { paddingBottom: sizes.dockPaddingY + bottom }]}>
      {notice}
      {children}
      {hint ? (
        <Text variant="caption" tone="text3" style={styles.hint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
