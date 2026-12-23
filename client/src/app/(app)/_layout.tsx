import { Link, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';

import { colors } from '@/components/ui';

/** Screens for a signed-in User; the root layout only mounts them with a session. */
export default function SignedInLayout() {
  const { t } = useTranslation();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.primary,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen
        name="index"
        options={{
          title: t('gallery.title'),
          headerRight: () => (
            <Link href="/account" accessibilityRole="link" style={{ paddingHorizontal: 12 }}>
              <Text style={{ color: colors.primary, fontWeight: '600' }}>{t('gallery.account')}</Text>
            </Link>
          ),
        }}
      />
      <Stack.Screen name="photos/[id]" options={{ title: t('photo.title') }} />
      <Stack.Screen name="account" options={{ title: t('account.title') }} />
    </Stack>
  );
}
