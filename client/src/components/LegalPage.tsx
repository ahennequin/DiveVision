import { Link } from 'expo-router';
import { FileText } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';

import { useLocale } from '@/i18n/useLanguage';
import { LEGAL_DRAFT, LEGAL_TEXTS, LEGAL_UPDATED, LEGAL_VERSION, type LegalPage } from '@/legal';
import { useSession } from '@/lib/auth';
import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, sizes, space } from '@/theme/tokens';

import { Footer } from './Footer';
import { Icon } from './Icon';
import { LanguagePicker } from './LanguagePicker';
import { Wordmark } from './Logo';
import { Text } from './Text';

const makeStyles = ({ colors }: Theme) =>
  ({
    screen: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space[3],
      paddingHorizontal: space[4],
      paddingVertical: space[2],
      borderBottomWidth: borderWidths.hairline,
      borderBottomColor: colors.border,
    },
    content: { padding: space[4], paddingBottom: space[8], gap: space[6] },
    column: {
      width: '100%',
      maxWidth: sizes.page.legal,
      alignSelf: 'center',
      gap: space[5],
    },
    top: { gap: space[2] },
    draft: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[1],
      paddingHorizontal: space[2],
      paddingVertical: space[1],
      borderRadius: radii.chip,
      borderWidth: borderWidths.hairline,
      backgroundColor: colors.warnBg,
      borderColor: colors.warnBorder,
    },
    section: { gap: space[2] },
    list: { gap: space[1], paddingLeft: space[2] },
    item: { flexDirection: 'row', gap: space[2] },
    footer: {
      borderTopWidth: borderWidths.hairline,
      borderTopColor: colors.border,
    },
  }) satisfies StyleMap;

/**
 * The header of the legal pages, which also serves signed-out visitors: the name and the language
 * picker. Signed out, the name leads to sign-in, since `/` is guarded and a link to it does nothing.
 */
function PublicHeader() {
  const { t } = useTranslation();
  const { session } = useSession();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.header}>
      <Link href={session ? '/' : '/sign-in'} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={t('common.appName')}>
          <Wordmark />
        </Pressable>
      </Link>
      <LanguagePicker />
    </View>
  );
}

/**
 * One legal text in the reading layout (680 px): title, the "Draft" tag while the texts are
 * unapproved, version and date, then the sections. Rendered from `src/legal/`, in the current
 * language, signed in or out.
 */
export function LegalPageView({ page }: { page: LegalPage }) {
  const { t } = useTranslation();
  const { language, formatDay } = useLocale();
  const styles = useThemedStyles(makeStyles);
  const doc = LEGAL_TEXTS[language.code][page];
  return (
    <View style={styles.screen}>
      <PublicHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <View style={styles.top}>
            {LEGAL_DRAFT ? (
              <View style={styles.draft} testID="legal-draft">
                <Icon icon={FileText} size="badge" color="warnText" />
                <Text variant="badge" tone="warnText">
                  {t('legal.draft')}
                </Text>
              </View>
            ) : null}
            <Text variant="display" accessibilityRole="header" aria-level={1}>
              {doc.title}
            </Text>
            <Text variant="small" tone="text3">
              {t('legal.meta', {
                version: LEGAL_VERSION,
                date: formatDay(LEGAL_UPDATED, true),
              })}
            </Text>
            <Text tone="text2">{doc.intro}</Text>
          </View>
          {doc.sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text variant="heading" accessibilityRole="header" aria-level={2}>
                {section.heading}
              </Text>
              {section.blocks.map((block, i) =>
                typeof block === 'string' ? (
                  <Text key={i} tone="text2">
                    {block}
                  </Text>
                ) : (
                  <View key={i} style={styles.list}>
                    {block.map((item) => (
                      <View key={item} style={styles.item}>
                        <Text tone="text2">•</Text>
                        <Text tone="text2" style={{ flex: 1 }}>
                          {item}
                        </Text>
                      </View>
                    ))}
                  </View>
                ),
              )}
            </View>
          ))}
          <View style={styles.footer}>
            <Footer language={false} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
