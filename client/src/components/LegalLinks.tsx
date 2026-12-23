import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { LEGAL_PAGES, type LegalPage } from '@/legal';
import { useTheme, useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space, textStyles } from '@/theme/tokens';

type Props = {
  /** The pages to link to, in order; all four by default. */
  pages?: readonly LegalPage[];
  /** Stack the links (a list on the Account screen) instead of wrapping them in a row. */
  vertical?: boolean;
};

const makeStyles = () =>
  ({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: space[4],
      rowGap: space[2],
    },
    column: { gap: space[2] },
  }) satisfies StyleMap;

/** Links to the public legal pages (`/legal/…`), which work signed in or out. */
export function LegalLinks({ pages = LEGAL_PAGES, vertical = false }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={vertical ? styles.column : styles.row}>
      {pages.map((page) => (
        <Link
          key={page}
          href={`/legal/${page}`}
          accessibilityRole="link"
          style={[textStyles.small, { color: colors.accent, textDecorationLine: 'underline' }]}
        >
          {t(`legal.${page}`)}
        </Link>
      ))}
    </View>
  );
}
