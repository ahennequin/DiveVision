import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { demoPair } from '@/lib/demoPair';
import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { sizes, space } from '@/theme/tokens';
import { useLayout } from '@/theme/useLayout';

import { BeforeAfter } from './BeforeAfter';
import { Footer } from './Footer';
import { Wordmark } from './Logo';
import { Text } from './Text';

/**
 * The welcome panel of the signed-out screens (UX-01): the promise over a live before/after of
 * the demo pair (`demoPair`, the only place that names its images).
 */
export function WelcomePanel() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.panel} testID="welcome-panel">
      <Wordmark />
      <Text variant="display">{t('signIn.promise')}</Text>
      <Text tone="text2">{t('signIn.promiseDetail')}</Text>
      <BeforeAfter before={demoPair.before} after={demoPair.after} />
    </View>
  );
}

/**
 * Frame of `/sign-in` and `/sign-up`: the welcome panel and the form, side by side from the
 * expanded breakpoint (the web), stacked below it, with the legal footer under both.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const { breakpoint } = useLayout();
  const split = breakpoint === 'expanded';
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.columns, split ? styles.split : null]}>
          <View style={split ? styles.column : styles.stacked}>
            <WelcomePanel />
          </View>
          <View style={[split ? styles.column : styles.stacked, styles.form]}>
            {children}
          </View>
        </View>
        <Footer />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    screen: { flex: 1, backgroundColor: colors.bg },
    content: { flexGrow: 1, justifyContent: 'center', padding: space[4], gap: space[6] },
    columns: { width: '100%', alignSelf: 'center', gap: space[6] },
    split: {
      maxWidth: sizes.page.content,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[8],
    },
    column: { flex: 1 },
    stacked: { width: '100%', maxWidth: sizes.page.form, alignSelf: 'center' },
    panel: { gap: space[3] },
    form: { gap: space[4] },
  }) satisfies StyleMap;
