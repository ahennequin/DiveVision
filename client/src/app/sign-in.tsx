import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, ErrorMessage, colors } from '@/components/ui';
import { SignedOutFooter } from '@/components/SignedOutFooter';
import { AppError } from '@/i18n/errors';
import { signIn, signUp } from '@/lib/auth';

type Mode = 'sign-in' | 'sign-up';

export default function SignInScreen() {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation();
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
      <View style={styles.card}>
        <Text style={styles.title}>{mode === 'sign-in' ? t('signIn.signInTitle') : t('signIn.signUpTitle')}</Text>
        <Text style={styles.subtitle}>{t('signIn.subtitle')}</Text>
        <TextInput
          accessibilityLabel={t('signIn.email')}
          placeholder={t('signIn.email')}
          autoCapitalize="none"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />
        <TextInput
          accessibilityLabel={t('signIn.password')}
          placeholder={t('signIn.password')}
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
          style={styles.input}
        />
        <ErrorMessage error={error} />
        {confirmEmail ? <Text style={styles.notice}>{t('signIn.confirmEmail')}</Text> : null}
        <Button
          label={mode === 'sign-in' ? t('signIn.signInButton') : t('signIn.signUpButton')}
          onPress={submit}
          busy={busy}
        />
        <Button
          label={mode === 'sign-in' ? t('signIn.toSignUp') : t('signIn.toSignIn')}
          variant="secondary"
          onPress={switchMode}
          disabled={busy}
        />
      </View>
      <SignedOutFooter />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 16, backgroundColor: colors.background },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: 12,
    padding: 24,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  subtitle: { color: colors.muted, marginBottom: 8 },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 16,
  },
  notice: { color: colors.primary },
});
