import { RetryableImage } from '@/components/RetryableImage';
import { VerticalGradient } from '@/components/ui/VerticalGradient';
import { useLargeContentLayout } from '@/hooks/useContentDimensions';
import { useMemo, type ReactNode } from 'react';
import { Easing, Platform, StyleSheet, View } from 'react-native';
import { easeGradient } from 'react-native-easing-gradient';

import { CAROUSEL_FADE_MS } from './carouselMotion';

function getGradientColors(colors: string[]) {
  return colors as unknown as readonly [string, string, ...string[]];
}

function getGradientLocations(locations: number[]) {
  return locations as unknown as readonly [number, number, ...number[]];
}

type HomeAtmosphereBackdropProps = {
  backgroundColor: string;
  blurhash?: string;
  imageUrl?: string;
  isDark: boolean;
  imageLayers?: ReactNode;
  imageTransitionDuration?: number;
};

export function HomeAtmosphereBackdrop({
  backgroundColor,
  blurhash,
  imageUrl,
  isDark,
  imageLayers,
  imageTransitionDuration = CAROUSEL_FADE_MS,
}: HomeAtmosphereBackdropProps) {
  const imageOpacity = isDark ? 0.42 : 0.58;
  const large = useLargeContentLayout();
  const placeholder = useMemo(() => (blurhash ? { blurhash } : undefined), [blurhash]);

  const atmosphereGradient = useMemo(
    () =>
      easeGradient({
        colorStops: isDark
          ? {
              0: { color: 'rgba(0,0,0,0.04)' },
              0.36: { color: 'rgba(0,0,0,0.12)' },
              0.72: { color: 'rgba(0,0,0,0.24)' },
              1: { color: 'rgba(0,0,0,0.36)' },
            }
          : {
              0: { color: 'rgba(255,255,255,0.03)' },
              0.34: { color: 'rgba(255,255,255,0.08)' },
              0.72: { color: 'rgba(255,255,255,0.2)' },
              1: { color: 'rgba(255,255,255,0.32)' },
            },
        easing: Easing.bezier(0.16, 0.0, 0.18, 1),
        extraColorStopsPerTransition: 36,
      }),
    [isDark],
  );

  return (
    <View style={[styles.backdrop, { backgroundColor }]}>
      {imageLayers ? (
        <>
          {imageLayers}
          <View style={[styles.tint, { backgroundColor, opacity: 1 - imageOpacity }]} />
        </>
      ) : imageUrl || blurhash ? (
        <RetryableImage
          uri={imageUrl}
          style={[styles.baseImage, { opacity: imageOpacity }]}
          placeholder={placeholder}
          cachePolicy="memory-disk"
          contentFit="cover"
          allowDownscaling={!(Platform.OS === 'android' && large)}
          placeholderContentFit="cover"
          contentPosition="center"
          blurRadius={60}
          transition={{ duration: imageTransitionDuration, timing: 'ease-in-out' }}
        />
      ) : null}
      <VerticalGradient
        colors={getGradientColors(atmosphereGradient.colors)}
        locations={getGradientLocations(atmosphereGradient.locations)}
        style={styles.gradient}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  baseImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  tint: { ...StyleSheet.absoluteFill, zIndex: 2 },
  gradient: { ...StyleSheet.absoluteFill, zIndex: 3 },
});
