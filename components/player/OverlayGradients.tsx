import { isMacCatalyst } from '@/lib/platform';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { usePlayer } from './PlayerContext';

export function ContentOverlayScrim() {
  const {
    controls: { fadeAnim },
  } = usePlayer();

  const fadeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fadeAnim.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.contentScrim, fadeAnimatedStyle]}
    />
  );
}

export function TopOverlayGradient({ compact = false }: { compact?: boolean }) {
  const {
    controls: { fadeAnim },
  } = usePlayer();

  const fadeAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: fadeAnim.value,
    };
  });

  return (
    <Animated.View
      style={[styles.topContainer, compact && styles.compactTitlebar, fadeAnimatedStyle]}
      pointerEvents="none"
    >
      <LinearGradient
        colors={[
          'rgba(0,0,0,0.72)',
          compact ? 'rgba(0,0,0,0.44)' : 'rgba(0,0,0,0.24)',
          'rgba(0,0,0,0.0)',
        ]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.fill}
      />
    </Animated.View>
  );
}

export function BottomOverlayGradient() {
  const {
    controls: { fadeAnim },
  } = usePlayer();

  const fadeAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: fadeAnim.value,
    };
  });

  return (
    <Animated.View
      style={[styles.bottomContainer, { left: 0, right: 0, bottom: 0 }, fadeAnimatedStyle]}
      pointerEvents="none"
    >
      <LinearGradient
        colors={['rgba(0,0,0,0.0)', 'rgba(0,0,0,0.28)', 'rgba(0,0,0,0.76)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.fill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  contentScrim: {
    backgroundColor: 'rgba(0,0,0,0.2)',
    zIndex: 5,
  },
  topContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    zIndex: 5,
    height: 100,
  },
  compactTitlebar: {
    height: 72,
  },
  bottomContainer: {
    position: 'absolute',
    zIndex: 5,
    height: isMacCatalyst ? 240 : 170,
  },
  fill: {
    width: '100%',
    height: '100%',
  },
});
