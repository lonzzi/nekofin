import {
  CAROUSEL_AUTO_INTERVAL_MS,
  CarouselBackdropImage,
  CarouselGradientScrim,
  CarouselImageLayer,
  CarouselOverlay,
  getCarouselItemTitle,
  carouselStyles as styles,
  useCarouselArtwork,
  useCarouselImageKeys,
  useCarouselImageReady,
} from '@/components/home/CarouselArtwork';
import {
  CAROUSEL_FADE_MS,
  getMountedCarouselIndexes,
  isCarouselSlideReady,
} from '@/components/home/carouselMotion';
import { getEpisodeCardRoute, getSeriesCardRoute } from '@/components/media/cardHelpers';
import { HeaderMediaFade } from '@/components/parallax/HeaderMediaFade';
import { SkeletonMediaHero } from '@/components/ui/Skeleton';
import { useContentDimensions } from '@/hooks/useContentDimensions';
import { useMediaAdapter } from '@/hooks/useMediaAdapter';
import { useAppTheme } from '@/lib/theme';
import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CarouselGestureSurface, useCarouselSwipe } from './CarouselGesture';
import { useMediaServers, useTracedRouter } from './runtime';

function ArtworkLayer({ slide, imageKey, setReady, style, backdrop, counterX }) {
  const markReady = useCarouselImageReady(imageKey, setReady);
  const theme = useAppTheme();
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.revealClip, { backgroundColor: theme.colors.background }, style]}
    >
      {backdrop ? (
        <CarouselBackdropImage imageInfo={slide.atmosphere} onImageReady={markReady} />
      ) : (
        <Animated.View
          style={[styles.revealImage, counterX && { transform: [{ translateX: counterX }] }]}
        >
          <CarouselImageLayer imageInfo={slide} onImageReady={markReady} />
        </Animated.View>
      )}
    </Animated.View>
  );
}

// Use the same image readiness rules and timing as iPad. A click during a
// fade queues the latest choice without tearing down the two visible layers.
function useCarouselMotion(slides, imageKeys, isFocused, width) {
  const [selected, select] = useState(null);
  const [requested, request] = useState(null);
  const [fade, setFade] = useState(null);
  const [ready, setImages] = useState({});
  const setReady = useCallback((key, loaded) => {
    setImages((prev) => {
      if (!!prev[key] === loaded) return prev;
      const images = { ...prev };
      if (loaded) images[key] = true;
      else delete images[key];
      return images;
    });
  }, []);
  const index = Math.max(
    0,
    slides.findIndex((slide) => slide.key === selected),
  );
  const current = slides[index]?.key;
  const next = slides.length > 1 ? slides[(index + 1) % slides.length].key : null;
  const target = slides.findIndex((slide) => slide.key === (fade?.key ?? requested));
  const canFade = isCarouselSlideReady(imageKeys[target], ready);
  const { swipe, onDrag, onRelease } = useCarouselSwipe({
    width,
    current,
    enabled: isFocused && slides.length > 1 && width > 0,
    interrupt() {
      // As on iPad, a drag takes over from the current cover, even
      // when the automatic fade has already started.
      fade?.progress.stopAnimation();
      setFade(null);
      request(null);
    },
    neighbor(direction) {
      const i = (index + direction + slides.length) % slides.length;
      return { key: slides[i].key, ready: isCarouselSlideReady(imageKeys[i], ready) };
    },
    select,
    request,
  });

  useEffect(() => {
    if (!isFocused || !next || requested || fade || swipe) return;
    const timer = setTimeout(() => request(next), CAROUSEL_AUTO_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [current, next, isFocused, requested, fade, swipe]);

  useEffect(() => {
    if (fade || !requested || swipe) return;
    if (!isFocused || target < 0 || requested === current) {
      request(null);
    } else if (canFade) {
      const progress = new Animated.Value(0);
      setFade({
        key: requested,
        progress,
        // The two titles share a baseline. Hand off at the midpoint so
        // neither text nor transparent logos are drawn over each other.
        outgoingLabel: progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }),
        incomingLabel: progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] }),
      });
      request(null);
    }
  }, [isFocused, requested, current, target, canFade, fade, swipe]);

  useEffect(() => {
    if (!fade) return;
    if (!isFocused || target < 0 || !canFade) {
      setFade(null);
      return;
    }
    const animation = Animated.timing(fade.progress, {
      toValue: 1,
      duration: CAROUSEL_FADE_MS,
      easing: Easing.inOut(Easing.sin),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) {
        select(fade.key);
        setFade(null);
      }
    });
    return () => animation.stop();
  }, [fade, isFocused, target, canFade]);

  const mounted = getMountedCarouselIndexes(index, slides.length);
  if (target >= 0 && !mounted.includes(target)) mounted.push(target);
  // Preload the next neighbor during the swipe, so a second stroke in
  // the same direction can start as soon as the first cover settles.
  if (swipe && slides.length > 3) {
    const ahead = (index + 2 * swipe.direction + slides.length) % slides.length;
    if (!mounted.includes(ahead)) mounted.push(ahead);
  }
  const layers = mounted.map((i) => {
    const slide = slides[i];
    if (swipe?.ready && (i === index || slide.key === swipe.key)) {
      const incoming = i !== index;
      const transform = [{ translateX: incoming ? swipe.incomingX : swipe.outgoingX }];
      const opacity = incoming ? swipe.progress : swipe.outgoing;
      return {
        i,
        slide,
        imageStyle: incoming ? { zIndex: 1, opacity: 1, transform } : { zIndex: 0, opacity: 1 },
        counterX: incoming ? swipe.counterX : null,
        backdropStyle: { zIndex: incoming ? 1 : 0, opacity: incoming ? swipe.progress : 1 },
        labelStyle: { transform, opacity },
      };
    }
    // Keep the outgoing cover opaque underneath the incoming image. Fading
    // both would expose the window background at the midpoint.
    const incoming = fade && i === target;
    const opacity = incoming ? fade.progress : i === index ? 1 : 0;
    return {
      i,
      slide: slides[i],
      imageStyle: { opacity, zIndex: incoming ? 1 : 0 },
      labelStyle: {
        opacity: incoming ? fade.incomingLabel : i === index ? (fade?.outgoingLabel ?? 1) : 0,
      },
    };
  });
  return { index, layers, request, setReady, onDrag, onRelease };
}

export function useCarouselHeaderLayers({
  items,
  isLoading,
  isFocused,
  getItemSource,
  showLogo,
  showServerSource,
  withBackdrop = false,
}) {
  const adapter = useMediaAdapter();
  const router = useTracedRouter();
  const { currentServer, setCurrentServer } = useMediaServers();
  const slides = useCarouselArtwork(items, adapter, getItemSource, showLogo, showServerSource);
  const imageKeys = useCarouselImageKeys(slides, withBackdrop);
  const { width } = useContentDimensions();
  const { index, layers, request, setReady, onDrag, onRelease } = useCarouselMotion(
    slides,
    imageKeys,
    isFocused,
    width,
  );
  const item = items[index];
  if (!item) return { headerImage: isLoading ? <SkeletonMediaHero /> : null };
  const open = () => {
    const route = item.type === 'Episode' ? getEpisodeCardRoute(item) : getSeriesCardRoute(item);
    if (!route) return;
    const server = getItemSource?.(item)?.server;
    if (server && server.id !== currentServer?.id) setCurrentServer(server);
    router.push(route);
  };
  const artwork = (backdrop) =>
    layers.map(({ i, slide, imageStyle, backdropStyle, counterX }) => (
      <ArtworkLayer
        key={slide.key}
        slide={slide}
        imageKey={backdrop ? imageKeys[i].atmosphere : imageKeys[i].hero}
        setReady={setReady}
        backdrop={backdrop}
        style={backdrop ? (backdropStyle ?? imageStyle) : imageStyle}
        counterX={counterX}
      />
    ));
  return {
    backgroundImageInfo: slides[index].atmosphere,
    backgroundLayers: withBackdrop ? artwork(true) : undefined,
    headerImage: (
      <View pointerEvents="none" style={styles.gestureSurface}>
        {artwork(false)}
        <CarouselGradientScrim />
      </View>
    ),
    headerOverlay: (
      <View pointerEvents="box-none" style={styles.overlayFrame}>
        {items.length > 1 && isFocused ? (
          <CarouselGestureSurface
            width={width}
            label={getCarouselItemTitle(item)}
            onOpen={open}
            onDrag={onDrag}
            onRelease={onRelease}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={getCarouselItemTitle(item)}
            enableFocusRing={false}
            style={StyleSheet.absoluteFill}
            onPress={open}
          />
        )}
        {layers.map(({ i, slide, labelStyle }) => (
          <Animated.View
            key={slide.key}
            pointerEvents="none"
            style={[styles.overlayFrame, labelStyle]}
          >
            <CarouselOverlay
              imageInfo={slide}
              item={items[i]}
              showLogo={showLogo}
              hasPagination={items.length > 1}
            />
          </Animated.View>
        ))}
        {items.length > 1 && (
          <View style={styles.paginationOverlay}>
            {slides.map(({ key }, i) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={getCarouselItemTitle(items[i])}
                accessibilityState={{ selected: index === i }}
                onPress={() => request(key)}
                style={[styles.dot, index === i && styles.dotActive]}
                hitSlop={5}
              />
            ))}
          </View>
        )}
      </View>
    ),
  };
}

// Win32 scroll views stop at the top edge, so the artwork needs no overscroll gutter.
export const resolveParallaxHeaderOverscrollExtent = () => 0;
export default function ParallaxScrollView({
  style,
  contentContainerStyle,
  headerHeight,
  headerImage,
  headerOverlay,
  fadeHeaderMedia,
  contentStyle,
  children,
}) {
  const HeaderMedia = fadeHeaderMedia ? HeaderMediaFade : View;
  return (
    <ScrollView style={style} contentContainerStyle={contentContainerStyle}>
      {headerImage && (
        <View style={[styles.container, { height: headerHeight }]}>
          <HeaderMedia style={StyleSheet.absoluteFill}>{headerImage}</HeaderMedia>
          {headerOverlay}
        </View>
      )}
      <View style={[contentStyle, headerOverlay == null && { marginTop: 0 }]}>{children}</View>
    </ScrollView>
  );
}
