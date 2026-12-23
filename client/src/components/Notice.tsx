import {
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react-native';
import { View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, space } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text, type TextTone } from './Text';

export type NoticeTone = 'warn' | 'danger' | 'ok' | 'info';

type Props = {
  tone: NoticeTone;
  /** Bold first line. */
  title?: string;
  children: string;
  /** One line with no card around it, as the near-limit line. */
  slim?: boolean;
  /** Announce it to screen readers at once (errors). */
  alert?: boolean;
};

const ICONS: Record<NoticeTone, LucideIcon> = {
  warn: TriangleAlert,
  danger: TriangleAlert,
  ok: CircleCheck,
  info: Info,
};

const TEXT_TONE: Record<NoticeTone, TextTone> = {
  warn: 'warnText',
  danger: 'dangerText',
  ok: 'okText',
  info: 'text2',
};

const makeStyles = ({ colors }: Theme) =>
  ({
    card: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space[3],
      padding: space[3],
      borderRadius: radii.card,
      borderWidth: borderWidths.hairline,
    },
    slim: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
    body: { flex: 1 },
    warn: { backgroundColor: colors.warnBg, borderColor: colors.warnBorder },
    danger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
    ok: { backgroundColor: colors.okBg, borderColor: colors.okText },
    info: { backgroundColor: colors.surface, borderColor: colors.border },
  }) satisfies StyleMap;

/** Design report 5.8: warn, danger, ok and info, with an icon, an optional title and text. */
export function Notice({ tone, title, children, slim, alert }: Props) {
  const styles = useThemedStyles(makeStyles);
  const textTone = TEXT_TONE[tone];
  return (
    <View
      accessible={alert ? true : undefined}
      accessibilityRole={alert ? 'alert' : undefined}
      style={slim ? styles.slim : [styles.card, styles[tone]]}>
      <Icon icon={ICONS[tone]} size={slim ? 'sm' : 'md'} color={textTone} />
      <View style={styles.body}>
        {title ? (
          <Text variant="smallStrong" tone={textTone}>
            {title}
          </Text>
        ) : null}
        <Text variant={slim ? 'caption' : 'small'} tone={textTone}>
          {children}
        </Text>
      </View>
    </View>
  );
}
