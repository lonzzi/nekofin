// Keep the mobile player layout. Fabric handles the mouse on Windows, and
// Animated drives the shared opacity styles without a separate worklet runtime.
import { derivePlayerOverlayLayout } from '@/components/player/playerLayout';
import { cloneElement, useRef } from 'react';
import { Animated } from 'react-native';

import { useDesktop } from './runtime';

export default Animated;
export const useAnimatedStyle = (style) => style();
export const useDerivedValue = (derive) => ({ value: derive() });
export const useCurrentTime = ({ time }) => time.value;
export const scheduleOnRN = (fn, ...args) => fn(...args);
export const withTiming = (value) => value;
export function useSharedValue(initial) {
  return useRef({
    value: initial,
    get() {
      return this.value;
    },
    set(next) {
      this.value = next;
    },
  }).current;
}

// The desktop overlay follows the player window, including in full screen.
export function useOverlayInsets() {
  const {
    viewport: { width, height },
  } = useDesktop();
  return {
    ...derivePlayerOverlayLayout(width, height),
    side: width < 720 ? 12 : 20,
    safeSideGap: 0,
    maxContentWidth: width,
  };
}
export const PlayerStatus = () => null;
// Windows reports the buffered range directly through the playback event.
// The separate mobile prefetch service and haptics aren't needed here.
export const ImpactFeedbackStyle = { Light: 'light' };
export function impactAsync() {}
export function selectionAsync() {}
export const usePlaybackCacheProgress = () => ({ sample: useRef(null) });

// The shared PlayerProgressSlider only needs a single-pointer pan with zero
// activation distance. Forward Windows responder capture and cancellation.
export const Gesture = {
  Pan() {
    return {
      enabled(value) {
        this.accept = value;
        return this;
      },
      minDistance() {
        return this;
      },
      maxPointers() {
        return this;
      },
      shouldCancelWhenOutside() {
        return this;
      },
      onStart(fn) {
        this.start = fn;
        return this;
      },
      onUpdate(fn) {
        this.update = fn;
        return this;
      },
      onEnd(fn) {
        this.finish = fn;
        return this;
      },
      onFinalize(fn) {
        this.finalize = fn;
        return this;
      },
    };
  },
};
export function GestureDetector({ gesture, children }) {
  const origin = useRef(0);
  // Recompute the parent's derived time and thumb as the pointer moves,
  // independently of the decoder's status updates.
  const { refreshProgress: refresh } = useDesktop();
  return cloneElement(children, {
    pointerEvents: 'box-only',
    onLayout: (event) => {
      children.props.onLayout?.(event);
      refresh();
    },
    onStartShouldSetResponder: () => gesture.accept,
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent: e }) => {
      origin.current = e.pageX - e.locationX;
      gesture.start({ x: e.locationX });
      refresh();
    },
    onResponderMove: ({ nativeEvent: e }) => {
      gesture.update({ x: e.pageX - origin.current });
      refresh();
    },
    onResponderRelease: () => {
      gesture.finish();
      gesture.finalize(null, true);
      refresh();
    },
    onResponderTerminate: () => {
      gesture.finalize(null, false);
      refresh();
    },
  });
}
