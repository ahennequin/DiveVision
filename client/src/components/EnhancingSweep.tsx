import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { motion } from '@/theme/tokens';

const BAND = 0.35;

const makeStyles = ({ colors }: Theme) =>
  ({
    fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
    band: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: `${BAND * 100}%`,
      backgroundColor: colors.primary,
      opacity: 0.18,
    },
  }) satisfies StyleMap;

/**
 * A soft band that sweeps across a photo while it is being enhanced (design report 5.9). Still
 * (no movement) when the system asks to reduce motion.
 */
export function EnhancingSweep() {
  const styles = useThemedStyles(makeStyles);
  const [progress] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const [reduced, setReduced] = useState(false);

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
        duration: motion.sweep,
        easing: Easing.bezier(...motion.easing),
        useNativeDriver: Platform.OS !== 'web',
        // An endless loop must not hold an InteractionManager handle.
        isInteraction: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, width, progress]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-width * BAND, width],
  });
  return (
    <View
      testID="enhancing-sweep"
      pointerEvents="none"
      style={styles.fill}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[styles.band, reduced ? null : { transform: [{ translateX }] }]} />
    </View>
  );
}
