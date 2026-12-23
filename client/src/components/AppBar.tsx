import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, sizes, space } from '@/theme/tokens';

import { IconButton } from './IconButton';
import { Wordmark } from './Logo';
import { Text } from './Text';

type Props = {
  /** A sub-screen: shows a back arrow and the title instead of the wordmark. */
  onBack?: () => void;
  title?: string;
  /** Icon buttons or actions on the right. */
  trailing?: ReactNode;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space[3],
      paddingHorizontal: space[2],
      backgroundColor: colors.bg,
      borderBottomWidth: borderWidths.hairline,
      borderBottomColor: colors.border,
    },
    left: { flexDirection: 'row', alignItems: 'center', gap: space[1], flexShrink: 1, paddingLeft: space[2] },
    leftBack: { paddingLeft: 0 },
    title: { flexShrink: 1 },
    trailing: { flexDirection: 'row', alignItems: 'center' },
  }) satisfies StyleMap;

/**
 * The bar at the top of every signed-in screen (design report 5.8): the wordmark on the left and
 * icon buttons on the right, or a back arrow and a title on a sub-screen. 60 px (68 on the web)
 * below the device's top inset.
 */
export function AppBar({ onBack, title, trailing }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { top } = useSafeAreaInsets();
  const height = Platform.OS === 'web' ? sizes.appBarWeb : sizes.appBar;
  return (
    <View style={[styles.bar, { height: height + top, paddingTop: top }]}>
      <View style={[styles.left, onBack ? styles.leftBack : null]}>
        {onBack ? (
          <>
            <IconButton icon={ArrowLeft} label={t('common.back')} onPress={onBack} />
            {title ? (
              <Text variant="heading" numberOfLines={1} accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
            ) : null}
          </>
        ) : (
          <Wordmark />
        )}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}
