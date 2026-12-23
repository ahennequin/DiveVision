import { useRouter, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AuthLayout } from '@/components/AuthLayout';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { Text } from '@/components/Text';
import { ErrorMessage } from '@/components/ui';
import { AppError } from '@/i18n/errors';
import { signIn } from '@/lib/auth';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { t } = useTranslation();
  const router = useRouter();
  // `/sign-up` sends the User here with `confirm=1` once the confirmation email is on its way.
  const { confirm } = useLocalSearchParams<{ confirm?: string }>();
  const styles = useThemedStyles(makeStyles);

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
      <ErrorMessage error={error} />
      {confirm === '1' ? <Notice tone="ok">{t('signIn.confirmEmail')}</Notice> : null}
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
