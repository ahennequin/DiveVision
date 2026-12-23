import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, space } from '@/theme/tokens';

import { Button } from './Button';
import { Text } from './Text';

type Props = {
  label: string;
  /** Explains what confirming does, shown with the confirm/cancel choice. */
  prompt: string;
  confirmLabel: string;
  /** Extra content under the question, e.g. a hint with a link. */
  children?: ReactNode;
  onConfirm: () => void;
  busy?: boolean;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    box: {
      gap: space[3],
      padding: space[4],
      borderRadius: radii.card,
      borderWidth: borderWidths.hairline,
      borderColor: colors.dangerBorder,
      backgroundColor: colors.surface,
    },
    row: { flexDirection: 'row', gap: space[3], flexWrap: 'wrap' },
  }) satisfies StyleMap;

/**
 * A destructive action that asks for confirmation in place, the same way on
 * web and native (no blocking browser dialog or platform alert). The question sits in a card with
 * a `danger` edge, with Cancel and the red button (design report 5.8).
 */
export function ConfirmButton({ label, prompt, confirmLabel, onConfirm, busy, children }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return <Button label={label} variant="dangerQuiet" onPress={() => setAsking(true)} />;
  }
  return (
    <View style={styles.box}>
      <Text>{prompt}</Text>
      {children}
      <View style={styles.row}>
        <Button
          label={t('common.cancel')}
          variant="ghost"
          fill={false}
          disabled={busy}
          onPress={() => setAsking(false)}
        />
        <Button label={confirmLabel} variant="danger" fill={false} busy={busy} onPress={onConfirm} />
      </View>
    </View>
  );
}
