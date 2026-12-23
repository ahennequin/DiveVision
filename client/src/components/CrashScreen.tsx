import { TriangleAlert } from 'lucide-react-native';
import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';

import { reportError } from '@/lib/errorReporting';

import { Button } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';
import { Centered } from './ui';

type Props = {
  /** Tries to render again; on the web the page is reloaded instead. */
  onRetry: () => void;
};

/** "Something went wrong": shown instead of the app when a screen throws while rendering. */
export function CrashScreen({ onRetry }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Centered>
      <Icon icon={TriangleAlert} size="lg" color="warnText" />
      <Text variant="heading" accessibilityRole="header" style={{ textAlign: 'center' }}>
        {t('crash.title')}
      </Text>
      <Text tone="text2" style={{ textAlign: 'center' }}>
        {t('crash.body')}
      </Text>
      <Button
        label={t('crash.reload')}
        onPress={() => {
          if (Platform.OS === 'web') globalThis.location.reload();
          else onRetry();
        }}
      />
      <Button
        label={t('crash.back')}
        variant="ghost"
        onPress={() => {
          router.replace('/');
          onRetry();
        }}
      />
    </Centered>
  );
}

/** Expo Router's route-level boundary: the same screen, and the error is reported once. */
export function RouteCrashScreen({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => reportError(error), [error]);
  return <CrashScreen onRetry={() => void retry()} />;
}

type State = { failed: boolean };

/** Catches render errors anywhere below it, reports them (when allowed) and shows `CrashScreen`. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    reportError(error);
  }

  render() {
    if (this.state.failed) return <CrashScreen onRetry={() => this.setState({ failed: false })} />;
    return this.props.children;
  }
}
