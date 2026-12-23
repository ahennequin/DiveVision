import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AuthLayout } from '@/components/AuthLayout';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { ResendEmail } from '@/components/ResendEmail';
import { Text } from '@/components/Text';
import { ErrorMessage } from '@/components/ui';
import { AppError, AuthFailure } from '@/i18n/errors';
import { resendConfirmation, signIn } from '@/lib/auth';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);

  // I-D: Supabase refused the sign-in because the email is not confirmed yet.
  const unconfirmed = error instanceof AuthFailure && error.code === 'email_not_confirmed';

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!email.trim() || !password) {
      setError(new AppError('errors.signIn.missingFields'));
      return;
    }
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      // Once signed in, the root layout swaps this screen for the gallery.
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <View style={styles.heading}>
        <Text variant="display">{t('signIn.signInTitle')}</Text>
        <Text tone="text2">{t('signIn.subtitle')}</Text>
      </View>
      <Field
        label={t('signIn.email')}
        autoCapitalize="none"
        autoComplete="email"
        inputMode="email"
        value={email}
        onChangeText={setEmail}
      />
      <Field
        label={t('signIn.password')}
        autoComplete="current-password"
        password
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <Button
        label={t('signIn.forgotPassword')}
        variant="quiet"
        fill={false}
        onPress={() => router.push('/forgot-password')}
      />
      {unconfirmed ? (
        <>
          <Notice tone="warn" title={t('signIn.unconfirmedTitle')}>
            {t('signIn.unconfirmedBody')}
          </Notice>
          <ResendEmail variant="quiet" onResend={() => resendConfirmation(email.trim())} />
        </>
      ) : (
        <ErrorMessage error={error} />
      )}
      <View style={styles.actions}>
        <Button label={t('signIn.signInButton')} onPress={submit} busy={busy} />
        <Button
          label={t('signIn.toSignUp')}
          variant="alt"
          onPress={() => router.replace('/sign-up')}
          disabled={busy}
        />
      </View>
    </AuthLayout>
  );
}

const makeStyles = () =>
  ({
    heading: { gap: space[1], marginTop: space[4] },
    actions: { gap: space[3] },
  }) satisfies StyleMap;
