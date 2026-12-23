import { Stack, useRouter } from 'expo-router';
import { CircleUser } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/AppBar';
import { IconButton } from '@/components/IconButton';
import { useTheme } from '@/theme/ThemeProvider';

/** Screens for a signed-in User; the root layout only mounts them with a session. */
export default function SignedInLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: colors.bg },
        header: ({ options, back, navigation }) => (
          <AppBar
            title={typeof options.title === 'string' ? options.title : undefined}
            onBack={back ? navigation.goBack : undefined}
            trailing={
              back ? (
                options.headerRight?.({ canGoBack: true })
              ) : (
                <IconButton
                  icon={CircleUser}
                  label={t('gallery.account')}
                  onPress={() => router.push('/account')}
                />
              )
            }
          />
        ),
      }}>
      <Stack.Screen name="index" options={{ title: t('gallery.title') }} />
      <Stack.Screen name="photos/[id]" options={{ title: t('photo.title') }} />
      <Stack.Screen name="account" options={{ title: t('account.title') }} />
    </Stack>
  );
}
