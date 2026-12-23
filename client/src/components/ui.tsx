import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { describeError } from '@/i18n/errors';
import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

import { Notice } from './Notice';

/** Shows `error` as client-written text in the current language (see `describeError`). */
export function ErrorMessage({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (error === null || error === undefined) return null;
  return (
    <Notice tone="danger" alert>
      {describeError(t, error)}
    </Notice>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: space[6],
      gap: space[3],
      backgroundColor: colors.bg,
    },
  }) satisfies StyleMap;

export function Centered({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={styles.centered}>{children}</View>;
}
