import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ConfirmButton } from '@/components/ConfirmButton';
import { LanguagePicker } from '@/components/LanguagePicker';
import { LegalLinks } from '@/components/LegalLinks';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import { ErrorMessage } from '@/components/ui';
import { getApi } from '@/lib/api';
import { signOut, useSession } from '@/lib/auth';
import { reportsEnabled, saveAccountChoice } from '@/lib/errorReporting';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { sizes, space } from '@/theme/tokens';

export default function AccountScreen() {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [error, setError] = useState<unknown>(null);
  const [reports, setReports] = useState(reportsEnabled);
  const [reportsError, setReportsError] = useState<unknown>(null);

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

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card padded>
        <Text variant="small" tone="text2">
          {t('account.signedInAs')}
        </Text>
        <Text variant="heading">{session?.user.email}</Text>
        <Button label={t('account.signOut')} variant="ghost" onPress={signOut} disabled={busy} />
      </Card>

      <Card padded>
        <Text variant="heading">{t('language.label')}</Text>
        <LanguagePicker />
      </Card>

      <Card padded>
        <Switch
          label={t('account.errorReports')}
          value={reports}
          onValueChange={(value) => void changeReports(value)}
        />
        <Text variant="small" tone="text2">
          {t('account.errorReportsHint')}
        </Text>
        <ErrorMessage error={reportsError} />
      </Card>

      <Card padded>
        <Text variant="heading">{t('legal.links')}</Text>
        <LegalLinks vertical />
      </Card>

      <Card padded>
        <Text variant="heading">{t('account.deleteHeading')}</Text>
        <Text tone="text2">{t('account.deleteExplanation')}</Text>
        <ErrorMessage error={error} />
        <ConfirmButton
          label={t('account.delete')}
          prompt={t('account.deletePrompt')}
          confirmLabel={t('account.deleteConfirm')}
          onConfirm={deleteAccount}
          busy={busy}
        />
      </Card>
    </ScrollView>
  );
}

const makeStyles = () =>
  ({
    content: {
      padding: space[4],
      gap: space[4],
      width: '100%',
      maxWidth: sizes.page.form,
      alignSelf: 'center',
    },
  }) satisfies StyleMap;
