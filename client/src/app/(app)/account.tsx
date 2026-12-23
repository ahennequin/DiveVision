import Constants from 'expo-constants';
import { Link, useRouter } from 'expo-router';
import { KeyRound, LogOut, Mail, Moon, Sun } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, Row, RowGroup } from '@/components/Card';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { LanguagePicker } from '@/components/LanguagePicker';
import { LegalLinks } from '@/components/LegalLinks';
import { Notice } from '@/components/Notice';
import { SegmentedControl, type Segment } from '@/components/SegmentedControl';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import { UsageMeter } from '@/components/UsageMeter';
import { ErrorMessage } from '@/components/ui';
import { useLocale } from '@/i18n/useLanguage';
import { getApi } from '@/lib/api';
import { signOut, useSession } from '@/lib/auth';
import { CONTACT_EMAIL } from '@/lib/contact';
import { reportsEnabled, saveAccountChoice } from '@/lib/errorReporting';
import { formatReopening } from '@/lib/quota';
import { useQuota } from '@/lib/useQuota';
import type { Appearance } from '@/theme/appearanceStore';
import { useTheme, useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { sizes, space, textStyles } from '@/theme/tokens';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.section}>
      <Text variant="smallStrong" tone="text2">
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function AccountScreen() {
  const { session } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const { t } = useTranslation();
  const { dateLocale } = useLocale();
  const { colors, appearance, setAppearance } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [error, setError] = useState<unknown>(null);
  const [reports, setReports] = useState(reportsEnabled);
  const [reportsError, setReportsError] = useState<unknown>(null);
  // Stays null when the usage route fails: the usage block and the photo count are left out.
  const quota = useQuota();

  const appearances: Segment<Appearance>[] = [
    { value: 'auto', label: t('account.appearanceAuto') },
    { value: 'light', label: t('account.appearanceLight'), icon: Sun },
    { value: 'dark', label: t('account.appearanceDark'), icon: Moon },
  ];

  const changeReports = async (value: boolean) => {
    setReportsError(null);
    try {
      await saveAccountChoice(value);
      setReports(value);
    } catch (e) {
      setReportsError(e);
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      await getApi().deleteAccount();
      // The root layout returns to sign-in once the session is gone.
      await signOut();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const linkStyle = [textStyles.small, { color: colors.accent, textDecorationLine: 'underline' as const }];
  const feedbackHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t('account.feedbackSubject'))}`;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <RowGroup>
        <Row
          label={session?.user.email ?? ''}
          detail={t('account.signedInAs')}
          trailing={<Icon icon={Mail} color="text3" />}
        />
        <Row
          label={t('account.changePassword')}
          trailing={<Icon icon={KeyRound} color="text3" />}
          onPress={() => router.push('/change-password')}
        />
        <Row label={t('account.signOut')} trailing={<Icon icon={LogOut} color="text3" />} onPress={signOut} />
      </RowGroup>

      {quota ? (
        <Section title={t('account.usage')}>
          <Card padded>
            <UsageMeter
              label={t('account.photosStored')}
              used={quota.photos_stored}
              limit={quota.photos_limit}
            />
            <UsageMeter
              label={t('account.enhancementsToday')}
              used={quota.uploads_today}
              limit={quota.uploads_limit}
              caption={t('account.resets', {
                time: formatReopening(Date.parse(quota.resets_at), now, dateLocale),
              })}
            />
          </Card>
        </Section>
      ) : null}

      <Section title={t('account.preferences')}>
        <RowGroup>
          <Row label={t('language.label')} trailing={<LanguagePicker />} />
          <Row
            label={t('account.appearance')}
            trailing={
              <SegmentedControl
                label={t('account.appearance')}
                segments={appearances}
                value={appearance}
                onValueChange={setAppearance}
              />
            }
          />
          <View style={styles.reports}>
            <Switch
              label={t('account.errorReports')}
              value={reports}
              onValueChange={(value) => void changeReports(value)}
            />
            <Text variant="small" tone="text2">
              {t('account.errorReportsHint')}
            </Text>
            <ErrorMessage error={reportsError} />
          </View>
        </RowGroup>
      </Section>

      <Section title={t('legal.links')}>
        <Card padded>
          <LegalLinks vertical />
        </Card>
      </Section>

      <Notice tone="info" title={t('account.betaTitle')}>
        {t('account.betaBody')}
      </Notice>
      <Link href={feedbackHref as never} accessibilityRole="link" style={linkStyle}>
        {t('account.feedback')}
      </Link>

      <Card padded>
        <Text variant="heading">{t('account.deleteHeading')}</Text>
        <Text tone="text2">{t('account.deleteExplanation')}</Text>
        <ErrorMessage error={error} />
        <ConfirmButton
          label={t('account.delete')}
          prompt={
            quota
              ? t('account.deletePromptCount', { count: quota.photos_stored })
              : t('account.deletePrompt')
          }
          confirmLabel={t('account.deleteConfirm')}
          onConfirm={deleteAccount}
          busy={busy}>
          <Text variant="small" tone="text2">
            {t('account.deleteHint')}{' '}
            <Link href="/" accessibilityRole="link" style={linkStyle}>
              {t('account.deleteGoToPhotos')}
            </Link>
          </Text>
        </ConfirmButton>
      </Card>

      <Text variant="caption" tone="text3" style={styles.version}>
        {t('account.version', { version: Constants.expoConfig?.version ?? '' })}
      </Text>
    </ScrollView>
  );
}

const makeStyles = () =>
  ({
    content: {
      padding: space[4],
      gap: space[5],
      width: '100%',
      maxWidth: sizes.page.form,
      alignSelf: 'center',
    },
    section: { gap: space[2] },
    reports: { padding: space[4], gap: space[2] },
    version: { textAlign: 'center' },
  }) satisfies StyleMap;
