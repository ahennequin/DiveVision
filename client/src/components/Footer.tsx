import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { sizes, space } from '@/theme/tokens';

import { LanguagePicker } from './LanguagePicker';
import { Text } from './Text';

const makeStyles = () =>
  ({
    footer: {
      width: '100%',
      maxWidth: sizes.page.form,
      alignSelf: 'center',
      paddingTop: space[4],
      gap: space[4],
    },
  }) satisfies StyleMap;

/**
 * The footer of the signed-out screens (and later the legal pages): the language picker and the
 * name behind the app. The legal links join it with the legal pages.
 */
export function Footer() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.footer}>
      <LanguagePicker />
      <Text variant="caption" tone="text3">
        {t('footer.project')}
      </Text>
    </View>
  );
}
