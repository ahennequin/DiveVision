import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { RESEND_COOLDOWN_SECONDS, useCooldown } from '@/lib/useCooldown';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

import { Button } from './Button';
import { Notice } from './Notice';
import { ErrorMessage } from './ui';

type Props = {
  /** Sends the email again; a rejection is shown to the User. */
  onResend: () => Promise<void>;
  /** The first email just went out, so the button starts in its cooldown. */
  cooling?: boolean;
  variant?: 'alt' | 'quiet';
};

/** "Send the email again", disabled with a countdown after each send. */
export function ResendEmail({ onResend, cooling = false, variant = 'alt' }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const cooldown = useCooldown(RESEND_COOLDOWN_SECONDS, cooling);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const press = async () => {
    if (busy || cooldown.remaining > 0) return;
    setBusy(true);
    setError(null);
    try {
      await onResend();
      setSent(true);
      cooldown.start();
    } catch (e) {
      setSent(false);
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const waiting = cooldown.remaining > 0;
  return (
    <View style={styles.box}>
      {sent ? <Notice tone="ok">{t('confirmEmail.sentAgain')}</Notice> : null}
      <ErrorMessage error={error} />
      <Button
        label={
          waiting
            ? t('confirmEmail.resendIn', { seconds: cooldown.remaining })
            : t('confirmEmail.resend')
        }
        variant={variant}
        onPress={press}
        busy={busy}
        disabled={waiting}
      />
    </View>
  );
}

const makeStyles = () => ({ box: { gap: space[3] } }) satisfies StyleMap;
