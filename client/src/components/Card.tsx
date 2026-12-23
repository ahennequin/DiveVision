import { ChevronRight } from 'lucide-react-native';
import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, shadows, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

const makeStyles = ({ scheme, colors }: Theme) =>
  ({
    card: {
      borderRadius: radii.card,
      borderWidth: borderWidths.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      // Dark look: lighter surfaces, no card shadow (design report 5.5).
      boxShadow: scheme === 'light' ? shadows.card : undefined,
    },
    padded: { padding: space[4], gap: space[3] },
    divider: { height: borderWidths.hairline, backgroundColor: colors.border },
    row: {
      minHeight: sizes.rowMin,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
      paddingHorizontal: space[4],
      paddingVertical: space[2],
    },
    rowText: { flex: 1 },
  }) satisfies StyleMap;

/** A surface with a 1 px edge and the card radius; `padded` adds its own spacing. */
export function Card({ children, padded = false }: { children: ReactNode; padded?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.card, padded ? styles.padded : null]}>{children}</View>;
}

/** Grouped rows in one card, with a 1 px divider between them. */
export function RowGroup({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const rows = Children.toArray(children);
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={styles.divider} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

type RowProps = {
  label: string;
  /** Secondary text under the label. */
  detail?: string;
  /** Something at the end of the row (a value, a control). */
  trailing?: ReactNode;
  /** Makes the row a button, with a chevron when there is no `trailing`. */
  onPress?: () => void;
};

/** A row of a `RowGroup`: at least 54 px tall, label (and detail) then optional trailing content. */
export function Row({ label, detail, trailing, onPress }: RowProps) {
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing();
  const content = (
    <>
      <View style={styles.rowText}>
        <Text variant="bodyStrong">{label}</Text>
        {detail ? (
          <Text variant="small" tone="text2">
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing ?? (onPress ? <Icon icon={ChevronRight} color="text3" /> : null)}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...focusProps}
      style={[styles.row, ringStyle]}>
      {content}
    </Pressable>
  );
}
