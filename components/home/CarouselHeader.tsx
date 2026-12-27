import { MacCarouselLayer } from '@/components/home/MacCarouselLayer';
import { getEpisodeCardRoute, getSeriesCardRoute } from '@/components/media/cardHelpers';
import type { GetMediaItemSource } from '@/components/media/mediaSource';
import { SkeletonMediaHero } from '@/components/ui/Skeleton';
import { useTracedRouter } from '@/hooks/performance/useTracedRouter';
import { useContentDimensions } from '@/hooks/useContentDimensions';
import { useMediaAdapter } from '@/hooks/useMediaAdapter';
import { useMediaServers } from '@/lib/contexts/MediaServerContext';
import { useTranslation } from '@/lib/i18n';
import { useAppTheme } from '@/lib/theme';
import { rememberDetailArtwork } from '@/services/media/detailArtwork';
import { MediaItem } from '@/services/media/types';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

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
  type CarouselImageInfo,
  type CarouselImageStatus,
} from './CarouselArtwork';
import {
  CAROUSEL_FADE_MS,
  getCarouselDragOffset,
  getCarouselPresentation,
  getCarouselSnapDuration,
  getCarouselSnapTarget,
  getMountedCarouselIndexes,
  isCarouselSlideReady,
} from './carouselMotion';

interface CarouselHeaderProps {
  items: MediaItem[];
  height: number;
  width?: number;
  isFocused: boolean;
  isLoading?: boolean;
  showLogo?: boolean;
  getItemSource?: GetMediaItemSource;
  showServerSource?: boolean;
  withBackdrop?: boolean;
}

function getRelativeIndex(index: number, direction: number, itemCount: number) {
  'worklet';
  if (itemCount <= 0) return 0;
  return (index + direction + itemCount) % itemCount;
}

type CarouselMotionProps = {
  index: number;
  count: number;
  width: number;
  activeIndex: SharedValue<number>;
  autoTarget: SharedValue<number>;
  autoProgress: SharedValue<number>;
  drag: SharedValue<number>;
  dragging: SharedValue<boolean>;
  dragReady: SharedValue<{ previous: boolean; next: boolean }>;
};

function useCarouselSlidePresentation({
  index,
  count,
  width,
  activeIndex,
  autoTarget,
  autoProgress,
  drag,
  dragging,
  dragReady,
}: CarouselMotionProps) {
  return useDerivedValue(() => {
    const current = activeIndex.value;
    const offset = drag.value;
    return getCarouselPresentation(
      index,
      current,
      count,
      autoTarget.value,
      autoProgress.value,
      offset,
      dragging.value,
      width,
      offset < 0 ? dragReady.value.next : dragReady.value.previous,
    );
  });
}

function CarouselSlide({
  imageInfo,
  imageKey,
  setImageReady,
  ...motion
}: CarouselMotionProps & {
  imageInfo?: CarouselImageInfo;
  imageKey?: string;
  setImageReady: CarouselImageStatus;
}) {
  const presentation = useCarouselSlidePresentation(motion);
  const frameStyle = useAnimatedStyle(() => {
    const { opacity, order, offset } = presentation.value;
    return { opacity, zIndex: order, transform: [{ translateX: offset }] };
  });
  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -presentation.value.offset }],
  }));
  const markReady = useCarouselImageReady(imageKey, setImageReady);
  return (
    <Animated.View pointerEvents="none" style={[styles.revealClip, frameStyle]}>
      <Animated.View style={[styles.revealImage, imageStyle]}>
        <CarouselImageLayer imageInfo={imageInfo} onImageReady={markReady} />
      </Animated.View>
    </Animated.View>
  );
}

function CarouselBackdropSlide({
  imageInfo,
  imageKey,
  setImageReady,
  ...motion
}: CarouselMotionProps & {
  imageInfo?: CarouselImageInfo['atmosphere'];
  imageKey?: string;
  setImageReady: CarouselImageStatus;
}) {
  const theme = useAppTheme();
  const presentation = useCarouselSlidePresentation(motion);
  const backdropStyle = useAnimatedStyle(() => {
    const { opacity, offset, order, textOpacity } = presentation.value;
    return { opacity: offset === 0 ? opacity : textOpacity, zIndex: order };
  });
  const markReady = useCarouselImageReady(imageKey, setImageReady);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }, backdropStyle]}
    >
      <CarouselBackdropImage imageInfo={imageInfo} onImageReady={markReady} />
    </Animated.View>
  );
}

function CarouselTextSlide({
  item,
  imageInfo,
  showLogo,
  ...motion
}: CarouselMotionProps & {
  item: MediaItem;
  imageInfo?: CarouselImageInfo;
  showLogo: boolean;
}) {
  const presentation = useCarouselSlidePresentation(motion);
  const textStyle = useAnimatedStyle(() => {
    const { textOpacity, textOffset } = presentation.value;
    return { opacity: textOpacity, transform: [{ translateX: textOffset }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.overlayFrame, textStyle]}>
      <CarouselOverlay
        item={item}
        imageInfo={imageInfo}
        showLogo={showLogo}
        hasPagination={motion.count > 1}
      />
    </Animated.View>
  );
}

export function useCarouselHeaderLayers({
  items,
  width,
  isFocused,
  isLoading = false,
  showLogo = false,
  getItemSource,
  showServerSource = true,
  withBackdrop = false,
}: CarouselHeaderProps) {
  const { t: tr } = useTranslation();
  const [carouselIndex, setCarouselIndex] = useState(0);
  const prefetchedImageUrlsRef = useRef(new Set<string>());
  const router = useTracedRouter('carousel');
  const queryClient = useQueryClient();
  const currentAdapter = useMediaAdapter();
  const { currentServer, setCurrentServer } = useMediaServers();
  const theme = useAppTheme();
  const { width: viewportWidth } = useContentDimensions();
  const dragX = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const dragReady = useSharedValue({ previous: false, next: false });
  const panActive = useSharedValue(false);
  const autoProgress = useSharedValue(0);
  const autoTargetValue = useSharedValue(-1);
  const pendingTarget = useSharedValue(-1);
  const readyImages = useSharedValue<Record<string, boolean>>({});
  const activeIndexValue = useSharedValue(0);
  const tapStartIndexValue = useSharedValue(0);
  const isGestureAnimating = useSharedValue(false);
  const itemCount = items.length;
  const hasImages = items.length > 0;
  // Gestures/preload stay structurally mounted regardless of focus (gated only by
  // `canReveal`) so returning to Home doesn't rebuild the carousel subtree on the
  // transition's last frame. `isFocused` only pauses/resumes side-effects
  // (timers, prefetch) below.
  const canReveal = items.length > 1;
  const cardWidth = Math.max(width ?? viewportWidth, 1);

  const carouselImageInfos = useCarouselArtwork(
    items,
    currentAdapter,
    getItemSource,
    showLogo,
    showServerSource,
  );
  const itemIdentity = carouselImageInfos.map(({ key }) => key).join('|');
  const imageKeys = useCarouselImageKeys(carouselImageInfos, withBackdrop);

  const handleCarouselItemPress = useCallback(
    (item: MediaItem) => {
      if (!item?.id) return;
      const source = getItemSource?.(item);
      rememberDetailArtwork({
        client: queryClient,
        server: source?.server ?? currentServer,
        adapter: source?.adapter ?? currentAdapter,
        item,
        targetItemId: item.id,
      });
      if (source && currentServer?.id !== source.server.id) setCurrentServer(source.server);

      const route = item.type === 'Episode' ? getEpisodeCardRoute(item) : getSeriesCardRoute(item);
      if (route) {
        router.push(route);
      } else if (item.seriesId) {
        router.push({ pathname: '/series/[id]', params: { id: item.seriesId } });
      }
    },
    [router, getItemSource, currentServer, currentAdapter, queryClient, setCurrentServer],
  );

  const handleCarouselItemPressAtIndex = useCallback(
    (index: number) => {
      const item = items[index];
      if (item) handleCarouselItemPress(item);
    },
    [handleCarouselItemPress, items],
  );

  const setImageReady = useCallback<CarouselImageStatus>(
    (key, ready) => {
      scheduleOnUI(() => {
        'worklet';
        const images = { ...readyImages.value };
        if (ready) images[key] = true;
        else delete images[key];
        readyImages.value = images;
      });
    },
    [readyImages],
  );

  // One fade drives the artwork, caption, and backdrop after both images settle.
  useAnimatedReaction(
    () => {
      const target = pendingTarget.value;
      return isFocused &&
        !isGestureAnimating.value &&
        isCarouselSlideReady(imageKeys[target], readyImages.value)
        ? target
        : -1;
    },
    (target) => {
      if (target < 0) return;
      pendingTarget.value = -1;
      autoProgress.value = 0;
      autoTargetValue.value = target;
      autoProgress.value = withTiming(
        1,
        { duration: CAROUSEL_FADE_MS, easing: Easing.inOut(Easing.sin) },
        (finished) => {
          if (!finished) return;
          activeIndexValue.value = target;
          autoTargetValue.value = -1;
          autoProgress.value = 0;
          scheduleOnRN(setCarouselIndex, target);
        },
      );
    },
  );

  useEffect(() => {
    if (isFocused) return;

    cancelAnimation(autoProgress);
    cancelAnimation(dragX);
    autoProgress.value = 0;
    autoTargetValue.value = -1;
    pendingTarget.value = -1;
    dragX.value = 0;
    isGestureAnimating.value = false;
  }, [autoProgress, autoTargetValue, dragX, isFocused, isGestureAnimating, pendingTarget]);

  const panGesture = useMemo(() => {
    const settle = (target: number) => {
      'worklet';
      const nextIndex = getRelativeIndex(
        activeIndexValue.value,
        target === 0 ? 0 : target < 0 ? 1 : -1,
        itemCount,
      );
      const finish = () => {
        'worklet';
        activeIndexValue.value = nextIndex;
        dragX.value = 0;
        isGestureAnimating.value = false;
        if (target !== 0) scheduleOnRN(setCarouselIndex, nextIndex);
      };
      const duration = getCarouselSnapDuration(dragX.value, target, cardWidth);
      // Repeated swipes can already reveal the entire destination. Commit now
      // instead of starting another cancellable 240 ms animation at its endpoint.
      if (duration === 0) {
        finish();
        return;
      }
      dragX.value = withTiming(target, { duration }, (finished) => {
        if (finished) finish();
      });
    };

    return Gesture.Pan()
      .enabled(canReveal)
      .activeOffsetX([-12, 12])
      .failOffsetY([-18, 18])
      .onStart(() => {
        panActive.value = true;
        isGestureAnimating.value = true;
        cancelAnimation(autoProgress);
        autoProgress.value = 0;
        autoTargetValue.value = -1;
        pendingTarget.value = -1;
        cancelAnimation(dragX);
        dragStartX.value = dragX.value;
        const current = activeIndexValue.value;
        // Keep a cold destination hidden throughout this gesture, even when
        // its image arrives midway through the swipe.
        dragReady.value = {
          previous: isCarouselSlideReady(
            imageKeys[getRelativeIndex(current, -1, itemCount)],
            readyImages.value,
          ),
          next: isCarouselSlideReady(
            imageKeys[getRelativeIndex(current, 1, itemCount)],
            readyImages.value,
          ),
        };
      })
      .onUpdate((event) => {
        dragX.value = getCarouselDragOffset(dragStartX.value, event.translationX, cardWidth);
      })
      .onEnd((event) => {
        // A quick flick may end before its last move is delivered as onUpdate.
        dragX.value = getCarouselDragOffset(dragStartX.value, event.translationX, cardWidth);
        const target = getCarouselSnapTarget(dragX.value, event.velocityX, cardWidth);
        const canRevealTarget = target < 0 ? dragReady.value.next : dragReady.value.previous;
        const next = getRelativeIndex(activeIndexValue.value, target < 0 ? 1 : -1, itemCount);
        if (target !== 0 && !canRevealTarget) {
          // The destination has stayed hidden during the drag. Leave the current
          // image in place and fade when the requested images can be displayed.
          dragX.value = 0;
          isGestureAnimating.value = false;
          pendingTarget.value = next;
        } else {
          settle(target);
        }
      })
      .onFinalize((_event, success) => {
        if (!success && panActive.value) settle(0);
        panActive.value = false;
      });
  }, [
    activeIndexValue,
    autoProgress,
    autoTargetValue,
    canReveal,
    cardWidth,
    dragReady,
    dragStartX,
    dragX,
    isGestureAnimating,
    imageKeys,
    itemCount,
    panActive,
    pendingTarget,
    readyImages,
  ]);

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(10)
        .onBegin(() => {
          tapStartIndexValue.value = activeIndexValue.value;
        })
        .onEnd((_event, success) => {
          if (success) {
            // A native toolbar or Drawer can cancel this touch after onBegin.
            // Only a recognized carousel tap should interrupt its automatic fade.
            cancelAnimation(autoProgress);
            autoProgress.value = 0;
            autoTargetValue.value = -1;
            pendingTarget.value = -1;
            scheduleOnRN(handleCarouselItemPressAtIndex, tapStartIndexValue.value);
          }
        }),
    [
      activeIndexValue,
      autoProgress,
      autoTargetValue,
      handleCarouselItemPressAtIndex,
      pendingTarget,
      tapStartIndexValue,
    ],
  );

  const carouselGesture = useMemo(
    () => (canReveal ? Gesture.Exclusive(panGesture, tapGesture) : tapGesture),
    [canReveal, panGesture, tapGesture],
  );

  useEffect(() => {
    prefetchedImageUrlsRef.current = new Set();
    cancelAnimation(autoProgress);
    cancelAnimation(dragX);
    activeIndexValue.value = 0;
    autoProgress.value = 0;
    autoTargetValue.value = -1;
    pendingTarget.value = -1;
    dragX.value = 0;
    isGestureAnimating.value = false;
    setCarouselIndex(0);
  }, [
    activeIndexValue,
    autoProgress,
    autoTargetValue,
    dragX,
    isGestureAnimating,
    itemIdentity,
    pendingTarget,
  ]);

  useEffect(() => {
    if (!isFocused || !canReveal) return;
    const timer = setInterval(() => {
      scheduleOnUI(() => {
        'worklet';
        if (isGestureAnimating.value || autoTargetValue.value >= 0 || pendingTarget.value >= 0)
          return;
        pendingTarget.value = getRelativeIndex(activeIndexValue.value, 1, itemCount);
      });
    }, CAROUSEL_AUTO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [
    activeIndexValue,
    autoTargetValue,
    canReveal,
    carouselIndex,
    isFocused,
    isGestureAnimating,
    itemCount,
    pendingTarget,
  ]);

  useEffect(() => {
    if (!isFocused) return;
    const imageUrls = Array.from(
      new Set(
        carouselImageInfos
          .flatMap((imageInfo) => [imageInfo.imageUrl, imageInfo.atmosphere?.imageUrl])
          .filter((imageUrl): imageUrl is string => Boolean(imageUrl)),
      ),
    );
    if (imageUrls.length === 0) return;

    const warmDiskUrls = imageUrls.filter(
      (imageUrl) => !prefetchedImageUrlsRef.current.has(imageUrl),
    );
    if (warmDiskUrls.length === 0) return;

    void Image.prefetch(warmDiskUrls, { cachePolicy: 'disk' })
      .then(() => {
        warmDiskUrls.forEach((imageUrl) => prefetchedImageUrlsRef.current.add(imageUrl));
      })
      .catch((error) => {
        console.warn('Failed to prefetch carousel images', error);
      });
  }, [carouselImageInfos, isFocused]);

  const currentItem = items[carouselIndex];
  const mountedIndexes = getMountedCarouselIndexes(carouselIndex, items.length);
  const motion = {
    count: items.length,
    width: cardWidth,
    activeIndex: activeIndexValue,
    autoTarget: autoTargetValue,
    autoProgress,
    drag: dragX,
    dragging: isGestureAnimating,
    dragReady,
  };
  const slideKey = (index: number) => carouselImageInfos[index].key;
  const showSkeleton = isLoading && !hasImages;

  const headerImage = (
    <View style={[styles.container, { height: '100%' }]}>
      {showSkeleton && <SkeletonMediaHero />}
      {!showSkeleton && !hasImages && (
        <View style={[StyleSheet.absoluteFill, styles.carouselPlaceholder]}>
          <Ionicons name="film-outline" size={52} color={theme.colors.textTertiary} />
        </View>
      )}
      {!showSkeleton && hasImages && (
        <GestureDetector gesture={carouselGesture}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={
              currentItem
                ? tr('media.openValue', { value: getCarouselItemTitle(currentItem) })
                : tr('media.openMedia')
            }
            onAccessibilityTap={() => {
              if (currentItem) handleCarouselItemPress(currentItem);
            }}
            style={styles.gestureSurface}
          >
            {mountedIndexes.map((index) => (
              <CarouselSlide
                key={slideKey(index)}
                {...motion}
                index={index}
                imageInfo={carouselImageInfos[index]}
                imageKey={imageKeys[index].hero}
                setImageReady={setImageReady}
              />
            ))}

            <CarouselGradientScrim />
          </View>
        </GestureDetector>
      )}
    </View>
  );

  const pagination = canReveal ? (
    <View style={styles.paginationOverlay}>
      {items.map((_, index) => (
        <View
          key={slideKey(index)}
          style={[styles.dot, index === carouselIndex && styles.dotActive]}
        />
      ))}
    </View>
  ) : null;

  const headerOverlay =
    !showSkeleton && hasImages ? (
      <View pointerEvents="none" style={[styles.container, { height: '100%' }]}>
        {mountedIndexes.map((index) => (
          <CarouselTextSlide
            key={slideKey(index)}
            {...motion}
            index={index}
            item={items[index]}
            imageInfo={carouselImageInfos[index]}
            showLogo={showLogo}
          />
        ))}
        {MacCarouselLayer && pagination ? (
          <MacCarouselLayer part="pagination" style={StyleSheet.absoluteFill}>
            {pagination}
          </MacCarouselLayer>
        ) : (
          pagination
        )}
      </View>
    ) : null;

  return {
    backgroundImageInfo: carouselImageInfos[carouselIndex]?.atmosphere,
    backgroundLayers:
      withBackdrop && hasImages
        ? mountedIndexes.map((index) => (
            <CarouselBackdropSlide
              key={slideKey(index)}
              {...motion}
              index={index}
              imageInfo={carouselImageInfos[index].atmosphere}
              imageKey={imageKeys[index].atmosphere}
              setImageReady={setImageReady}
            />
          ))
        : undefined,
    headerImage,
    headerOverlay,
  };
}

export function CarouselHeader(props: CarouselHeaderProps) {
  const { headerImage, headerOverlay } = useCarouselHeaderLayers(props);

  return (
    <View style={[styles.container, { height: props.height }]}>
      <View style={StyleSheet.absoluteFill}>{headerImage}</View>
      {!!headerOverlay && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {headerOverlay}
        </View>
      )}
    </View>
  );
}
