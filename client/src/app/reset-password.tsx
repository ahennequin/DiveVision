import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { AuthLayout } from '@/components/AuthLayout';
import { BackToSignIn } from '@/components/BackToSignIn';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { Text } from '@/components/Text';
import { ErrorMessage } from '@/components/ui';
import { AppError } from '@/i18n/errors';
import { updatePassword, useSession } from '@/lib/auth';
import { MIN_PASSWORD_LENGTH } from '@/lib/policy';
import { useTheme, useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

/**
 * I-C, second half: where the emailed link lands. supabase-js turns the link into a session
 * (`detectSessionInUrl`), so a session here means a valid link and none means an expired or used
 * one. Saving the new password leaves that session in place: the User ends signed in.
 */
export default function ResetPasswordScreen() {
  const { session, loading } = useSession();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!password) {
      setError(new AppError('errors.reset.missingPassword'));
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      router.replace('/');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <AuthLayout>
        <ActivityIndicator color={colors.primary} />
      </AuthLayout>
    );
  }

  if (session === null) {
    return (
      <AuthLayout>
        <View style={styles.heading}>
          <Text variant="display">{t('resetPassword.title')}</Text>
        </View>
        <Notice tone="warn" title={t('resetPassword.expiredTitle')}>
          {t('resetPassword.expiredBody')}
        </Notice>
        <Button label={t('resetPassword.sendNew')} onPress={() => router.replace('/forgot-password')} />
        <BackToSignIn />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <View style={styles.heading}>
        <Text variant="display">{t('resetPassword.title')}</Text>
        <Text tone="text2">{t('resetPassword.subtitle')}</Text>
      </View>
      <Field
        label={t('resetPassword.newPassword')}
        hint={t('signIn.passwordHint', { min: MIN_PASSWORD_LENGTH })}
        autoComplete="new-password"
        password
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <ErrorMessage error={error} />
      <Button label={t('resetPassword.save')} onPress={submit} busy={busy} />
    </AuthLayout>
  );
}

const makeStyles = () => ({ heading: { gap: space[1], marginTop: space[4] } }) satisfies StyleMap;
