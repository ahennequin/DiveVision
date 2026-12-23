import '@/i18n';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator } from 'react-native';

import { AppErrorBoundary, RouteCrashScreen } from '@/components/CrashScreen';
import { Centered } from '@/components/ui';
import { Text } from '@/components/Text';
import { AuthProvider, useSession } from '@/lib/auth';
import { configResult } from '@/lib/config';
import { LEGAL_PAGES } from '@/legal';
import { applyAccountChoice, initErrorReporting } from '@/lib/errorReporting';
import { useAppFonts } from '@/theme/fonts';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

// Reports unhandled errors when a DSN is configured and the User has not opted out.
initErrorReporting();

// Expo Router's boundary for a route that throws; `AppErrorBoundary` covers the rest.
export const ErrorBoundary = RouteCrashScreen;

// Keep the native splash screen up until the typefaces are loaded (a no-op where there is none).
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const fontsReady = useAppFonts();
  useEffect(() => {
    if (fontsReady) SplashScreen.hide();
  }, [fontsReady]);
  if (!fontsReady) return null;
  return (
    <ThemeProvider>
      <AppErrorBoundary>
        <ThemedRoot />
      </AppErrorBoundary>
    </ThemeProvider>
  );
}

function ThemedRoot() {
  const { t } = useTranslation();
  const { scheme } = useTheme();
  if (configResult.error !== null) {
    return (
      <Centered>
        <Text variant="heading">{t('config.notConfigured')}</Text>
        {/* A developer diagnostic (variable names), not interface text, so it is not translated. */}
        <Text tone="text2" style={{ textAlign: 'center' }}>
          {configResult.error}
        </Text>
      </Centered>
    );
  }
  return (
    <AuthProvider>
      {/* Light icons on the dark look and the other way round. */}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <RootNavigator />
    </AuthProvider>
  );
}

export function RootNavigator() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { session, loading } = useSession();
  // The account's choice about error reports wins over the device copy once it is known.
  const accountMetadata = session?.user.user_metadata;
  useEffect(() => applyAccountChoice(accountMetadata), [accountMetadata]);

  if (loading) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}>
      {/* The legal pages are public: reachable signed in or out, and the store listing links. */}
      {LEGAL_PAGES.map((page) => (
        <Stack.Screen key={page} name={`legal/${page}`} options={{ title: t(`legal.${page}`) }} />
      ))}
      <Stack.Protected guard={session !== null}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Signed-in Users are sent past both routes, to the gallery. */}
      <Stack.Protected guard={session === null}>
        <Stack.Screen name="sign-in" options={{ title: t('common.appName') }} />
        <Stack.Screen name="sign-up" options={{ title: t('common.appName') }} />
        <Stack.Screen name="forgot-password" options={{ title: t('common.appName') }} />
      </Stack.Protected>
      {/* The emailed link signs the User in, then they choose a password here: open to both. */}
      <Stack.Screen name="reset-password" options={{ title: t('common.appName') }} />
    </Stack>
  );
}
