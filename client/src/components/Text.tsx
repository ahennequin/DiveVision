import { Text as NativeText, type TextProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { textStyles, type Palette, type TextVariant } from '@/theme/tokens';

export type TextTone = keyof Pick<
  Palette,
  | 'text'
  | 'text2'
  | 'text3'
  | 'accent'
  | 'primary'
  | 'onPrimary'
  | 'onAlt'
  | 'warnText'
  | 'dangerText'
  | 'okText'
  | 'onDanger'
  | 'onChip'
>;

type Props = TextProps & {
  variant?: TextVariant;
  /** Which text colour of the current look to use; `text` by default. */
  tone?: TextTone;
};

/** Text in one of the chart's type roles (design report 5.4), coloured from the current look. */
export function Text({ variant = 'body', tone = 'text', style, ...rest }: Props) {
  const { colors } = useTheme();
  return <NativeText {...rest} style={[textStyles[variant], { color: colors[tone] }, style]} />;
}
