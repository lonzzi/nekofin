import {
  getCarouselDragOffset,
  getCarouselSnapDuration,
  getCarouselSnapTarget,
} from '@/components/home/carouselMotion';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet } from 'react-native';

import { createCarouselScroll, DRAG_SLOP, getScrollSnap, SCROLL_CENTER } from './carouselScroll';

// The masked artwork is an offscreen composition surface. Keep input on the
// visible overlay so Windows can route Precision Touchpad gestures to it.
export function CarouselGestureSurface({ width, label, onOpen, onDrag, onRelease }) {
  const scroller = useRef(null);
  const [laidOut, setLaidOut] = useState(false);
  const pointer = useRef(null);
  const moved = useRef(false);
  const callbacks = useRef({ onDrag, onRelease });
  const center = () => scroller.current?.scrollTo({ x: SCROLL_CENTER, y: 0, animated: false });
  const scroll = useMemo(
    () =>
      createCarouselScroll(width, {
        center,
        drag: (distance, replay) => callbacks.current.onDrag(distance, replay),
        release: (distance) => callbacks.current.onRelease(distance, true),
      }),
    [width],
  );
  useLayoutEffect(() => {
    callbacks.current = { onDrag, onRelease };
    scroll.resume();
  });
  useEffect(() => scroll.dispose, [scroll]);

  // Touchpads and touchscreens use the native scroller. A left mouse drag
  // needs pointer events, which are delivered separately from touch input.
  function pointerDown({ nativeEvent: e }) {
    moved.current = false;
    if (e.pointerType === 'mouse' && e.button === 0 && !scroll.active()) {
      pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  }
  function pointerMove({ nativeEvent: e }) {
    const start = pointer.current;
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    if (!moved.current) {
      if (Math.abs(dx) < DRAG_SLOP || Math.abs(dx) < Math.abs(e.clientY - start.y) * 1.4) return;
      moved.current = true;
    }
    onDrag(dx);
  }
  function pointerUp({ nativeEvent: e }, cancelled = false) {
    if (pointer.current?.id !== e.pointerId) return;
    if (moved.current) onRelease(cancelled ? 0 : e.clientX - pointer.current.x);
    pointer.current = null;
  }

  return (
    <ScrollView
      ref={scroller}
      horizontal
      // RNW applies indicator visibility only after it knows the content size.
      showsHorizontalScrollIndicator={!laidOut}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onContentSizeChange={() => {
        setLaidOut(true);
        center();
      }}
      onScrollBeginDrag={(e) => scroll.begin(e.nativeEvent.contentOffset.x)}
      onScroll={(e) => {
        if (!pointer.current) scroll.scroll(e.nativeEvent.contentOffset.x);
      }}
      onScrollEndDrag={scroll.end}
      onMomentumScrollBegin={scroll.end}
      onMomentumScrollEnd={scroll.reset}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        enableFocusRing={false}
        style={{ width: width + 2 * SCROLL_CENTER, height: '100%' }}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={(event) => pointerUp(event, true)}
        onPress={() => {
          if (!scroll.active() && !moved.current) onOpen();
        }}
      />
    </ScrollView>
  );
}

export function useCarouselSwipe({
  width,
  current,
  enabled,
  neighbor,
  select,
  request,
  interrupt,
}) {
  const active = useRef(null);
  const [swipe, setSwipe] = useState(null);
  useLayoutEffect(() => {
    if (!active.current) setSwipe(null);
    return () => {
      const old = active.current;
      active.current = null;
      old?.progress.stopAnimation();
    };
  }, [current, width, enabled]);

  function onDrag(dx, replay = false) {
    if (!enabled) return;
    if (active.current?.settling) return false;
    const direction = dx < 0 ? 1 : -1;
    if (active.current?.direction !== direction) {
      if (Math.abs(dx) < DRAG_SLOP) {
        if (active.current) {
          active.current.distance = 0;
          active.current.progress.setValue(0);
        }
        return;
      }
      const { key, ready } = neighbor(direction);
      interrupt();
      // Keep transforms on the same driver even if a fast gesture reaches
      // the edge before release, leaving no snap animation to start.
      const progress = new Animated.Value(0);
      const offset = direction * width;
      const next = {
        key,
        ready,
        direction,
        progress,
        distance: dx,
        outgoing: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        outgoingX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -offset] }),
        incomingX: progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }),
        counterX: progress.interpolate({ inputRange: [0, 1], outputRange: [-offset, 0] }),
      };
      active.current = next;
      setSwipe(next);
    }
    const move = active.current;
    move.distance = replay ? 0 : getCarouselDragOffset(0, dx, width);
    move.progress.setValue(Math.abs(move.distance) / width);
  }

  function onRelease(restingDistance, scrolling = false) {
    const move = active.current;
    if (!move || move.settling) return;
    move.settling = true;
    const snap = scrolling ? getScrollSnap(restingDistance, width, move.distance) : null;
    const target =
      snap?.target ?? getCarouselSnapTarget(restingDistance ?? move.distance, 0, width);
    const commit = target * move.direction < 0;
    const done = () => {
      if (active.current !== move) return;
      // A completed page can be followed by another native event before
      // React commits the new neighbors. Keep that stroke queued until then.
      if (!commit || !move.ready) active.current = null;
      setSwipe(null);
      if (commit) {
        if (move.ready) select(move.key);
        else request(move.key);
      }
    };
    const duration =
      snap?.duration ?? getCarouselSnapDuration(move.distance, commit ? target : 0, width);
    if (!move.ready || !duration) return done();
    Animated.timing(move.progress, {
      toValue: commit ? 1 : 0,
      duration,
      easing: scrolling ? Easing.inOut(Easing.sin) : Easing.out(Easing.cubic),
      useNativeDriver: false,
      isInteraction: false,
    }).start(({ finished }) => {
      if (finished) done();
    });
  }
  return { swipe, onDrag, onRelease };
}
