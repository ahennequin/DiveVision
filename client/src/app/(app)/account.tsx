import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { ConfirmButton } from '@/components/ConfirmButton';
import { LanguagePicker } from '@/components/LanguagePicker';
import { Button, ErrorMessage, colors } from '@/components/ui';
import { getApi } from '@/lib/api';
import { signOut, useSession } from '@/lib/auth';

export default function AccountScreen() {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation();
  const [error, setError] = useState<unknown>(null);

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
    <View style={styles.content}>
      <Text style={styles.label}>{t('account.signedInAs')}</Text>
      <Text style={styles.email}>{session?.user.email}</Text>
      <Button label={t('account.signOut')} variant="secondary" onPress={signOut} disabled={busy} />

      <View style={styles.language}>
        <Text style={styles.heading}>{t('language.label')}</Text>
        <LanguagePicker />
      </View>

      <View style={styles.danger}>
        <Text style={styles.heading}>{t('account.deleteHeading')}</Text>
        <Text style={styles.muted}>{t('account.deleteExplanation')}</Text>
        <ErrorMessage error={error} />
        <ConfirmButton
          label={t('account.delete')}
          prompt={t('account.deletePrompt')}
          confirmLabel={t('account.deleteConfirm')}
          onConfirm={deleteAccount}
          busy={busy}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  label: { color: colors.muted },
  email: { color: colors.text, fontSize: 18, fontWeight: '600' },
  language: { marginTop: 24, gap: 8 },
  danger: { marginTop: 24, gap: 8 },
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  muted: { color: colors.muted },
});
