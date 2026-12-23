import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AuthLayout } from '@/components/AuthLayout';
import { BackToSignIn } from '@/components/BackToSignIn';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { Text } from '@/components/Text';
import { ErrorMessage } from '@/components/ui';
import { AppError } from '@/i18n/errors';
import { requestPasswordReset } from '@/lib/auth';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

/** I-C, first half: ask for a reset link. The answer is the same whether or not the email has an account. */
export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!email.trim()) {
      setError(new AppError('errors.forgot.missingEmail'));
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <View style={styles.heading}>
        <Text variant="display">{t('forgotPassword.title')}</Text>
        <Text tone="text2">{t('forgotPassword.subtitle')}</Text>
      </View>
      {sent ? (
        <Notice tone="ok">{t('forgotPassword.sent')}</Notice>
      ) : (
        <>
          <Field
            label={t('signIn.email')}
            autoCapitalize="none"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={submit}
          />
          <ErrorMessage error={error} />
          <Button label={t('forgotPassword.send')} onPress={submit} busy={busy} />
        </>
      )}
      <BackToSignIn />
    </AuthLayout>
  );
}

const makeStyles = () => ({ heading: { gap: space[1], marginTop: space[4] } }) satisfies StyleMap;
