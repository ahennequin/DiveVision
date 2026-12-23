import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronsLeftRight } from 'lucide-react-native';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, motion, radii, shadows, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

type Props = {
  /** The Original's URL. */
  before: string;
  /** The Enhanced Image's URL. */
  after: string;
  /** Play the reveal once on mount: the line sweeps across, uncovering the Enhanced Image. */
  reveal?: boolean;
  /** Fill the width with square corners (the phone Photo screen) instead of a rounded card. */
  edgeToEdge?: boolean;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const STEP = 0.1;

/**
 * The Original (left of the divider) over the Enhanced Image (right). Drag anywhere on the image,
 * tap a label to jump to that side, or (screen readers) adjust it like a slider. With `reveal`
 * the line first sweeps across once (design report 5.9).
 */
export function BeforeAfter({ before, after, reveal = false, edgeToEdge = false }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const [position, setPosition] = useState(reveal ? 1 : 0.5);
  const sweep = useRef<Animated.CompositeAnimation | null>(null);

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

  useEffect(() => {
    if (!reveal) return;
    let active = true;
    const value = new Animated.Value(1);
    const listener = value.addListener(({ value: v }) => setPosition(v));
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!active) return;
      if (reduced) {
        setPosition(0.5);
        return;
      }
      // Across the whole photo first, then back to the middle.
      const easing = Easing.bezier(...motion.revealEasing);
      const across = Math.round(motion.reveal * 0.62);
      sweep.current = Animated.sequence([
        Animated.timing(value, { toValue: 0, duration: across, easing, useNativeDriver: false }),
        Animated.timing(value, {
          toValue: 0.5,
          duration: motion.reveal - across,
          easing,
          useNativeDriver: false,
        }),
      ]);
      sweep.current.start();
    });
    return () => {
      active = false;
      sweep.current?.stop();
      value.removeListener(listener);
    };
  }, [reveal]);

  /** Moves the divider by hand; a reveal still running gives way to it. */
  const moveTo = (value: number) => {
    sweep.current?.stop();
    setPosition(clamp(value));
  };

  // Every child but the labels ignores touches, so `locationX` is relative to the frame.
  const followTouch = (event: GestureResponderEvent) => {
    if (width > 0) moveTo(event.nativeEvent.locationX / width);
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    sweep.current?.stop();
    const delta = event.nativeEvent.actionName === 'increment' ? STEP : -STEP;
    setPosition((p) => clamp(p + delta));
  };

  const percent = Math.round(position * 100);

  return (
    <View style={[styles.wrapper, edgeToEdge ? styles.wrapperBleed : null]}>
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
        style={[styles.frame, edgeToEdge ? styles.frameBleed : null, { aspectRatio }]}>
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
        <Label
          label={t('beforeAfter.original')}
          accessibilityLabel={t('beforeAfter.showOriginal')}
          side="left"
          onPress={() => moveTo(1)}
          styles={styles}
        />
        <Label
          label={t('beforeAfter.enhanced')}
          accessibilityLabel={t('beforeAfter.showEnhanced')}
          side="right"
          onPress={() => moveTo(0)}
          styles={styles}
        />
      </View>
    </View>
  );
}

/** A label on the photo; tapping it shows that side whole. */
function Label({
  label,
  accessibilityLabel,
  side,
  onPress,
  styles,
}: {
  label: string;
  accessibilityLabel: string;
  side: 'left' | 'right';
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      {...focusProps}
      style={[styles.tag, side === 'left' ? styles.tagLeft : styles.tagRight, ringStyle]}>
      <Text variant="meta" tone="onChip">
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    wrapper: { width: '100%', maxWidth: sizes.page.wide, alignSelf: 'center' },
    wrapperBleed: { maxWidth: undefined },
    // Photos sit on the dark well in both looks (design report 5.1).
    frame: {
      width: '100%',
      overflow: 'hidden',
      borderRadius: radii.card,
      backgroundColor: colors.well,
      cursor: 'pointer',
      userSelect: 'none',
    },
    frameBleed: { borderRadius: 0 },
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
      top: space[2],
      cursor: 'pointer',
      paddingHorizontal: space[2],
      paddingVertical: space[1],
      borderRadius: radii.chip,
      backgroundColor: colors.chip,
    },
    tagLeft: { left: space[2] },
    tagRight: { right: space[2] },
  }) satisfies StyleMap;
