import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronsLeftRight } from 'lucide-react-native';
import {
  Image,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, shadows, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

type Props = {
  /** The Original's URL. */
  before: string;
  /** The Enhanced Image's URL. */
  after: string;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const STEP = 0.1;

/**
 * The Original (left of the divider) over the Enhanced Image (right). Drag
 * anywhere on the image, use the Before/Split/After shortcuts, or (screen
 * readers) adjust it like a slider.
 */
export function BeforeAfter({ before, after }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const [position, setPosition] = useState(0.5);

  useEffect(() => {
    let active = true;
    // The Enhanced Image has the Original's shape, and its size up to the backend's long-edge cap.
    // (Callback form: react-native-web has no promise-returning getSize.)
    Image.getSize(
      after,
      (w, h) => {
        if (active && w > 0 && h > 0) setAspectRatio(w / h);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [after]);

  // Every child ignores touches, so `locationX` is relative to the frame.
  const followTouch = (event: GestureResponderEvent) => {
    if (width > 0) setPosition(clamp(event.nativeEvent.locationX / width));
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const delta = event.nativeEvent.actionName === 'increment' ? STEP : -STEP;
    setPosition((p) => clamp(p + delta));
  };

  const percent = Math.round(position * 100);

  return (
    <View style={styles.wrapper}>
      <View
        testID="before-after"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('beforeAfter.label')}
        accessibilityHint={t('beforeAfter.hint')}
        accessibilityValue={{ min: 0, max: 100, now: percent, text: t('beforeAfter.value', { percent }) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAccessibilityAction}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={followTouch}
        onResponderMove={followTouch}
        style={[styles.frame, { aspectRatio }]}>
        <View style={[StyleSheet.absoluteFill, styles.passThrough]}>
          <Image
            testID="after-image"
            source={{ uri: after }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        </View>
        <View style={[styles.clip, { width: position * width }]} testID="before-clip">
          <Image
            testID="before-image"
            source={{ uri: before }}
            style={{ width, height: '100%' }}
            resizeMode="cover"
          />
        </View>
        <View style={[styles.divider, { left: position * width - sizes.comparisonLine / 2 }]} />
        <View style={[styles.handle, { left: position * width - sizes.handle / 2 }]} testID="comparison-handle">
          <Icon icon={ChevronsLeftRight} color="well" />
        </View>
        <View style={[styles.tag, styles.tagLeft]}>
          <Text variant="meta" tone="onChip">
            {t('beforeAfter.before')}
          </Text>
        </View>
        <View style={[styles.tag, styles.tagRight]}>
          <Text variant="meta" tone="onChip">
            {t('beforeAfter.after')}
          </Text>
        </View>
      </View>
      <View style={styles.shortcuts}>
        {(
          [
            ['before', 'showBefore', 1],
            ['split', 'showSplit', 0.5],
            ['after', 'showAfter', 0],
          ] as const
        ).map(([name, showKey, value]) => (
          <Shortcut
            key={name}
            label={t(`beforeAfter.${name}`)}
            accessibilityLabel={t(`beforeAfter.${showKey}`)}
            selected={position === value}
            onPress={() => setPosition(value)}
            styles={styles}
          />
        ))}
      </View>
    </View>
  );
}

function Shortcut({
  label,
  accessibilityLabel,
  selected,
  onPress,
  styles,
}: {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      {...focusProps}
      style={[styles.shortcut, selected ? styles.shortcutSelected : null, ringStyle]}>
      <Text variant="bodyStrong" tone={selected ? 'onPrimary' : 'text'}>
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    wrapper: { width: '100%', maxWidth: sizes.page.wide, alignSelf: 'center', gap: space[3] },
    // Photos sit on the dark well in both looks (design report 5.1).
    frame: {
      width: '100%',
      overflow: 'hidden',
      borderRadius: radii.card,
      backgroundColor: colors.well,
      cursor: 'pointer',
      userSelect: 'none',
    },
    passThrough: { pointerEvents: 'none' },
    clip: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      overflow: 'hidden',
      pointerEvents: 'none',
    },
    divider: {
      position: 'absolute',
      pointerEvents: 'none',
      top: 0,
      bottom: 0,
      width: sizes.comparisonLine,
      backgroundColor: colors.handle,
    },
    handle: {
      position: 'absolute',
      pointerEvents: 'none',
      top: '50%',
      marginTop: -sizes.handle / 2,
      width: sizes.handle,
      height: sizes.handle,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.handle,
      borderWidth: borderWidths.ring,
      borderColor: colors.brandWarm,
      boxShadow: shadows.handle,
    },
    tag: {
      position: 'absolute',
      pointerEvents: 'none',
      top: space[2],
      paddingHorizontal: space[2],
      paddingVertical: space[1],
      borderRadius: radii.chip,
      backgroundColor: colors.chip,
    },
    tagLeft: { left: space[2] },
    tagRight: { right: space[2] },
    shortcuts: { flexDirection: 'row', justifyContent: 'center', gap: space[2] },
    shortcut: {
      minHeight: sizes.button.compact,
      paddingHorizontal: space[4],
      justifyContent: 'center',
      borderRadius: radii.full,
      borderWidth: borderWidths.hairline,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
      cursor: 'pointer',
    },
    shortcutSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  }) satisfies StyleMap;
