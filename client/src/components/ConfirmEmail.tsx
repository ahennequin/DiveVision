import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { resendConfirmation } from '@/lib/auth';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

import { BackToSignIn } from './BackToSignIn';
import { Button } from './Button';
import { ResendEmail } from './ResendEmail';
import { Text } from './Text';

/** U-C: the state after sign-up that needs a confirmed email. */
export function ConfirmEmail({ email, onUseAnother }: { email: string; onUseAnother: () => void }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.box} testID="confirm-email">
      <View style={styles.heading}>
        <Text variant="display">{t('confirmEmail.title')}</Text>
        <Text tone="text2">{t('confirmEmail.body', { email })}</Text>
      </View>
      <ResendEmail cooling onResend={() => resendConfirmation(email)} />
      <Button label={t('confirmEmail.useAnother')} variant="ghost" onPress={onUseAnother} />
      <BackToSignIn />
    </View>
  );
}

const makeStyles = () =>
  ({
    box: { gap: space[4] },
    heading: { gap: space[1], marginTop: space[4] },
  }) satisfies StyleMap;
