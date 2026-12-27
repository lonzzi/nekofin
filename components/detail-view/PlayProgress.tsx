import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export function PlayProgress({
  progressPercent,
  style,
}: {
  progressPercent: number;
  style: StyleProp<ViewStyle>;
}) {
  const progressScale = useSharedValue(0);

  useEffect(() => {
    progressScale.value = withTiming(progressPercent / 100, {
      duration: 800,
    });
  }, [progressPercent, progressScale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progressScale.value }],
  }));

  return <Animated.View pointerEvents="none" style={[style, animatedStyle]} />;
}
