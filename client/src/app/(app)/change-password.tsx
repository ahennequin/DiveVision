import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { ErrorMessage } from '@/components/ui';
import { AppError } from '@/i18n/errors';
import { updatePassword, useSession } from '@/lib/auth';
import { MIN_PASSWORD_LENGTH } from '@/lib/policy';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { sizes, space } from '@/theme/tokens';

/**
 * Account > Change password: one field, as drawn. The signed-in session is what authorises the
 * change (no current password is asked), so a missing or expired session is refused here and a
 * session the server rejects comes back from `updatePassword` as the same message.
 */
export default function ChangePasswordScreen() {
  const { session } = useSession();
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async () => {
    if (busy) return;
    setSaved(false);
    setError(null);
    if (!password) {
      setError(new AppError('errors.reset.missingPassword'));
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(new AppError('errors.reset.tooShort'));
      return;
    }
    if (!session) {
      setError(new AppError('errors.auth.session_expired'));
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      setPassword('');
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Field
        label={t('changePassword.newPassword')}
        hint={t('signIn.passwordHint', { min: MIN_PASSWORD_LENGTH })}
        autoComplete="new-password"
        password
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <ErrorMessage error={error} />
      {saved ? <Notice tone="ok">{t('changePassword.saved')}</Notice> : null}
      <Button label={t('changePassword.save')} onPress={submit} busy={busy} />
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
