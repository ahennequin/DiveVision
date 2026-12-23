import { Check } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, focusRing, motion, radii, sizes, space, states } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';

/**
 * What a gallery tile shows (design report 5.7): `ready` the Enhanced Image; `waiting` the
 * Original dimmed (queued, enhancing, retrying, uploading); `failed` greyscale; `loading` a
 * shimmer while the thumbnail loads.
 */
export type TileState = 'ready' | 'waiting' | 'failed' | 'loading';

type Props = {
  /** The thumbnail's URL; none yet shows the plain well. */
  uri?: string;
  state?: TileState;
  /** In select mode: whether this tile is part of the selection. Undefined outside select mode. */
  selected?: boolean;
  /** One status badge, drawn over the photo's bottom-left corner. */
  badge?: ReactNode;
  /** Anything else on the photo, e.g. an upload ring. */
  overlay?: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  /** The side of the square in px; the gallery computes it from its columns. */
  size?: number;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    tile: {
      aspectRatio: 1,
      overflow: 'hidden',
      borderRadius: Platform.OS === 'web' ? radii.tileWeb : radii.tile,
      backgroundColor: colors.well,
      cursor: 'pointer',
      // The focus ring is the overlay below; the browser's own `auto` outline would add a second
      // ring around the tile.
      outlineStyle: 'solid',
      outlineWidth: 0,
    },
    pressed: { transform: [{ scale: states.pressedScale }] },
    selectedInset: {
      borderWidth: borderWidths.selected,
      borderColor: colors.primary,
      borderRadius: Platform.OS === 'web' ? radii.tileWeb : radii.tile,
    },
    focusInset: {
      position: 'absolute',
      top: focusRing.offset,
      left: focusRing.offset,
      right: focusRing.offset,
      bottom: focusRing.offset,
      borderWidth: focusRing.width,
      borderColor: colors.primary,
      borderRadius: Platform.OS === 'web' ? radii.tileWeb : radii.tile,
    },
    image: { width: '100%', height: '100%' },
    fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    badge: { position: 'absolute', left: space[2], bottom: space[2] },
    overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
    tick: {
      position: 'absolute',
      top: space[2],
      right: space[2],
      width: sizes.icon.lg,
      height: sizes.icon.lg,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    untick: {
      position: 'absolute',
      top: space[2],
      right: space[2],
      width: sizes.icon.lg,
      height: sizes.icon.lg,
      borderRadius: radii.full,
      borderWidth: borderWidths.ring,
      borderColor: colors.handle,
      backgroundColor: colors.chip,
    },
    shimmer: { backgroundColor: colors.handle, width: '40%' },
  }) satisfies StyleMap;

/** The shimmer of a loading tile: a band of light crossing it, still with "reduce motion". */
function Shimmer({ styles }: { styles: ReturnType<typeof makeStyles> }) {
  const [reduced, setReduced] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => active && setReduced(value));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (reduced || width === 0) return;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.shimmer,
        easing: Easing.bezier(...motion.easing),
        useNativeDriver: Platform.OS !== 'web',
        // An endless loop must not hold an InteractionManager handle: FlatList waits for
        // interactions to end before rendering past its first rows.
        isInteraction: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, width, progress]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-width, width * 2.5],
  });
  return (
    <View
      testID="tile-shimmer"
      pointerEvents="none"
      style={styles.fill}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View
        style={[styles.fill, styles.shimmer, { opacity: states.shimmerOpacity }, reduced ? null : { transform: [{ translateX }] }]}
      />
    </View>
  );
}

/** One photo in the gallery grid (design report 5.7 and 5.8). */
export function Tile({
  uri,
  state = 'ready',
  selected,
  badge,
  overlay,
  accessibilityLabel,
  onPress,
  size,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { focused, focusProps } = useFocusRing();
  const filter =
    // A CSS filter string: React Native parses it too, while react-native-web drops the array form.
    state === 'waiting'
      ? `brightness(${states.waitingBrightness}) saturate(${states.waitingSaturation})`
      : state === 'failed'
        ? `grayscale(1) brightness(${states.failedBrightness})`
        : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.tile,
        size === undefined ? null : { width: size },
        pressed ? styles.pressed : null,
      ]}>
      <View style={[styles.fill, filter ? { filter } : null]}>
        {uri ? <Image source={{ uri }} style={styles.image} resizeMode="cover" /> : null}
      </View>
      {state === 'loading' ? <Shimmer styles={styles} /> : null}
      {overlay ? <View style={styles.overlay}>{overlay}</View> : null}
      {badge ? <View style={styles.badge}>{badge}</View> : null}
      {selected === true ? <View pointerEvents="none" style={[styles.fill, styles.selectedInset]} /> : null}
      {selected === true ? (
        <View style={styles.tick}>
          <Icon icon={Check} size="sm" color="onPrimary" />
        </View>
      ) : selected === false ? (
        <View style={styles.untick} />
      ) : null}
      {focused ? <View testID="tile-focus-ring" pointerEvents="none" style={styles.focusInset} /> : null}
    </Pressable>
  );
}
