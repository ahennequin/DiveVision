import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { sizes, space } from '@/theme/tokens';

import { LanguagePicker } from './LanguagePicker';
import { LegalLinks } from './LegalLinks';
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
    wide: { maxWidth: sizes.page.legal },
  }) satisfies StyleMap;

type Props = {
  /** Show the language picker (the legal pages carry it in their header instead). */
  language?: boolean;
  /** Match the width of the legal pages' reading column. */
  wide?: boolean;
};

/**
 * The footer of the signed-out screens and the legal pages: the language picker, the links to the
 * four legal pages and the name behind the app.
 */
export function Footer({ language = true, wide = false }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.footer, wide ? styles.wide : null]}>
      {language ? <LanguagePicker /> : null}
      <LegalLinks />
      <Text variant="caption" tone="text3">
        {t('footer.project')}
      </Text>
    </View>
  );
}
