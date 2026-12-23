import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import { borderWidths, motion, sizes } from '@/theme/tokens';

/** The share of the circle the moving arc covers. */
const ARC = 0.3;

/**
 * The ring a tile shows while its photo is being sent (design report 5.7): a light track with an
 * arc turning on it. The API reports no upload progress, so the arc is not a percentage; it holds
 * still with "reduce motion".
 */
export function UploadRing() {
  const { colors } = useTheme();
  const [reduced, setReduced] = useState(false);
  const [turn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => active && setReduced(value));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: motion.sweep / 2,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, turn]);

  const size = sizes.progressRing;
  const stroke = borderWidths.ring;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View testID="upload-ring" pointerEvents="none">
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={colors.onChip}
            strokeOpacity={0.3}
            strokeWidth={stroke}
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={colors.onChip}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${circumference * ARC} ${circumference}`}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}
