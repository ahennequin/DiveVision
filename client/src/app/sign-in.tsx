import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Footer } from '@/components/Footer';
import { Wordmark } from '@/components/Logo';
import { Notice } from '@/components/Notice';
import { Text } from '@/components/Text';
import { ErrorMessage } from '@/components/ui';
import { AppError } from '@/i18n/errors';
import { signIn, signUp } from '@/lib/auth';
import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { sizes, space } from '@/theme/tokens';

type Mode = 'sign-in' | 'sign-up';

export default function SignInScreen() {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [error, setError] = useState<unknown>(null);
  const [confirmEmail, setConfirmEmail] = useState(false);

  const submit = async () => {
    setError(null);
    setConfirmEmail(false);
    if (!email.trim() || !password) {
      setError(new AppError('errors.signIn.missingFields'));
      return;
    }
    setBusy(true);
    try {
      if (mode === 'sign-in') {
        await signIn(email.trim(), password);
      } else if ((await signUp(email.trim(), password)) === 'confirm-email') {
        setConfirmEmail(true);
        setMode('sign-in');
      }
      // Once signed in, the root layout swaps this screen for the gallery.
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const switchMode = () => {
    setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in');
    setError(null);
    setConfirmEmail(false);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.form}>
          <Wordmark />
          <View style={styles.heading}>
            <Text variant="display">
              {mode === 'sign-in' ? t('signIn.signInTitle') : t('signIn.signUpTitle')}
            </Text>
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
            autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            password
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={submit}
          />
          <ErrorMessage error={error} />
          {confirmEmail ? <Notice tone="ok">{t('signIn.confirmEmail')}</Notice> : null}
          <View style={styles.actions}>
            <Button
              label={mode === 'sign-in' ? t('signIn.signInButton') : t('signIn.signUpButton')}
              onPress={submit}
              busy={busy}
            />
            <Button
              label={mode === 'sign-in' ? t('signIn.toSignUp') : t('signIn.toSignIn')}
              variant="alt"
              onPress={switchMode}
              disabled={busy}
            />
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
    form: { width: '100%', maxWidth: sizes.page.form, alignSelf: 'center', gap: space[4] },
    heading: { gap: space[1], marginTop: space[4] },
    actions: { gap: space[3] },
  }) satisfies StyleMap;
