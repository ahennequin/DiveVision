import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AuthLayout } from '@/components/AuthLayout';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { ConfirmEmail } from '@/components/ConfirmEmail';
import { Field } from '@/components/Field';
import { Text } from '@/components/Text';
import { LegalLinks } from '@/components/LegalLinks';
import { ErrorMessage } from '@/components/ui';
import { AppError } from '@/i18n/errors';
import { signUp } from '@/lib/auth';
import { MIN_PASSWORD_LENGTH, POLICY_VERSION } from '@/lib/policy';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

export default function SignUpScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // The address a confirmation email was sent to, once sign-up needs one.
  const [confirming, setConfirming] = useState<string | null>(null);
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);

  const submit = async () => {
    // The button is disabled until the box is ticked; Enter in the password field comes here too.
    if (!accepted || busy) return;
    setError(null);
    if (!email.trim() || !password) {
      setError(new AppError('errors.signIn.missingFields'));
      return;
    }
    setBusy(true);
    try {
      const consent = { version: POLICY_VERSION, acceptedAt: new Date().toISOString() };
      if ((await signUp(email.trim(), password, consent)) === 'confirm-email') {
        setConfirming(email.trim());
      }
      // Signed straight in: the root layout swaps this screen for the gallery.
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (confirming !== null) {
    return (
      <AuthLayout>
        <ConfirmEmail
          email={confirming}
          onUseAnother={() => {
            setConfirming(null);
            setPassword('');
            setAccepted(false);
          }}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <View style={styles.heading}>
        <Text variant="display">{t('signIn.signUpTitle')}</Text>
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
        hint={t('signIn.passwordHint', { min: MIN_PASSWORD_LENGTH })}
        autoComplete="new-password"
        password
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <Checkbox checked={accepted} onChange={setAccepted} label={t('signIn.consent')} />
      <LegalLinks pages={['terms', 'privacy']} />
      <ErrorMessage error={error} />
      <View style={styles.actions}>
        <Button
          label={t('signIn.signUpButton')}
          onPress={submit}
          busy={busy}
          disabled={!accepted}
        />
        <Button
          label={t('signIn.toSignIn')}
          variant="alt"
          onPress={() => router.replace('/sign-in')}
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
