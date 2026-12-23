import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useTheme, useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { betaTag, borderWidths, fonts, logoSvg, sizes, wordmark } from '@/theme/tokens';

import { Text } from './Text';

/** "The split lens" (design report 5.3): a circle cut by the comparison line, with its knob. */
export function LogoMark({ size = sizes.mark.lg }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox={logoSvg.viewBox}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Path d={logoSvg.left} fill={colors.brandCool} />
      <Path d={logoSvg.right} fill={colors.brandWarm} />
      <Rect {...logoSvg.line} fill={colors.text} />
      <Circle {...logoSvg.knob} fill={colors.text} />
    </Svg>
  );
}

const makeStyles = ({ colors }: Theme) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: wordmark.betaGap },
  word: { flexDirection: 'row', alignItems: 'baseline' },
  dive: {
    fontFamily: fonts.sansBold,
    fontSize: wordmark.size,
    lineHeight: wordmark.lineHeight,
    letterSpacing: wordmark.tracking,
    color: colors.text,
  },
  vision: {
    fontFamily: fonts.sans,
    fontSize: wordmark.size,
    lineHeight: wordmark.lineHeight,
    letterSpacing: wordmark.tracking,
    color: colors.text,
  },
  beta: {
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: betaTag.radius,
    paddingHorizontal: betaTag.paddingX,
    paddingVertical: betaTag.paddingY,
  },
  betaText: {
    fontFamily: fonts.mono,
    fontSize: betaTag.fontSize,
    lineHeight: betaTag.lineHeight,
    letterSpacing: betaTag.tracking,
    textTransform: 'uppercase',
  },
}) satisfies StyleMap;

/** The mark, the name ("Dive" bold, "Vision" regular) and the beta tag (UX-10). */
export function Wordmark({ beta = true }: { beta?: boolean }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel={t('common.appName')}>
      <LogoMark size={sizes.mark.lg} />
      <View style={styles.word}>
        <Text style={styles.dive}>Dive</Text>
        <Text style={styles.vision}>Vision</Text>
      </View>
      {beta ? (
        <View style={styles.beta}>
          <Text variant="meta" tone="text3" style={styles.betaText}>
            {t('common.beta')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
