import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { Button } from './Button';

/** "← Back to sign in", with the small return arrow. */
export function BackToSignIn() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Button
      label={t('signIn.backToSignIn')}
      variant="quiet"
      icon={ArrowLeft}
      fill={false}
      onPress={() => router.replace('/sign-in')}
    />
  );
}
