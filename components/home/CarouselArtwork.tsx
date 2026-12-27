import { HOME_CAROUSEL_IMAGE_WIDTHS } from '@/components/home/homePerformanceConfig';
import { CarouselArtwork } from '@/components/home/MacCarouselLayer';
import { ItemImage } from '@/components/ItemImage';
import { getSourcedMediaKey, type GetMediaItemSource } from '@/components/media/mediaSource';
import { RetryableImage } from '@/components/RetryableImage';
import { ThemedText } from '@/components/ThemedText';
import { GlassCard } from '@/components/ui/GlassCard';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { VerticalGradient } from '@/components/ui/VerticalGradient';
import { useLargeContentLayout } from '@/hooks/useContentDimensions';
import { t as tr, useTranslation } from '@/lib/i18n';
import { useAppTheme } from '@/lib/theme';
import { formatRating } from '@/lib/utils';
import type { MediaAdapter, MediaItem } from '@/services/media/types';
import { useCallback, useEffect, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import type { CarouselImageKeys } from './carouselMotion';

export type CarouselImageInfo = {
  key: string;
  atmosphere?: {
    blurhash?: string;
    imageUrl?: string;
  };
  imageUrl?: string;
  blurhash?: string;
  logoImageUrl?: string;
  serverName?: string;
};

function getCarouselItemKey(item: MediaItem, index: number) {
  return item.id ?? `${item.type}-${item.seriesId ?? index}`;
}

export function getCarouselItemTitle(item: MediaItem) {
  return item.seriesName || item.name || tr('media.untitled');
}

export function useCarouselImageKeys(
  carouselImageInfos: CarouselImageInfo[],
  withBackdrop: boolean,
) {
  return useMemo<CarouselImageKeys[]>(
    () =>
      carouselImageInfos.map(({ key, imageUrl, atmosphere }) => ({
        hero: imageUrl ? JSON.stringify([key, 'hero', imageUrl]) : undefined,
        atmosphere:
          withBackdrop && atmosphere?.imageUrl
            ? JSON.stringify([key, 'atmosphere', atmosphere.imageUrl])
            : undefined,
      })),
    [carouselImageInfos, withBackdrop],
  );
}

export type CarouselImageStatus = (key: string, ready: boolean) => void;

export function useCarouselImageReady(
  imageKey: string | undefined,
  setImageReady: CarouselImageStatus,
) {
  useEffect(
    () => () => {
      if (imageKey) setImageReady(imageKey, false);
    },
    [imageKey, setImageReady],
  );
  return useCallback(() => {
    if (imageKey) setImageReady(imageKey, true);
  }, [imageKey, setImageReady]);
}

export function CarouselBackdropImage({
  imageInfo,
  onImageReady,
}: {
  imageInfo?: CarouselImageInfo['atmosphere'];
  onImageReady: () => void;
}) {
  const large = useLargeContentLayout();
  const blurhash = imageInfo?.blurhash;
  const placeholder = useMemo(() => (blurhash ? { blurhash } : undefined), [blurhash]);
  if (!imageInfo?.imageUrl && !placeholder) return null;
  return (
    <RetryableImage
      uri={imageInfo?.imageUrl}
      style={StyleSheet.absoluteFill}
      placeholder={placeholder}
      contentFit="cover"
      placeholderContentFit="cover"
      blurRadius={60}
      priority="low"
      enforceEarlyResizing
      allowDownscaling={!(Platform.OS === 'android' && large)}
      cachePolicy="memory-disk"
      onDisplay={onImageReady}
      onError={onImageReady}
    />
  );
}

type CarouselImageLayerProps = {
  imageInfo?: CarouselImageInfo;
  onImageReady: () => void;
};

export function CarouselImageLayer({ imageInfo, onImageReady }: CarouselImageLayerProps) {
  const theme = useAppTheme();
  const large = useLargeContentLayout();
  const mediaBackgroundColor = theme.isDark ? theme.colors.background : '#141416';
  const imageUrl = imageInfo?.imageUrl;

  if (imageUrl) {
    return (
      <CarouselArtwork
        uri={imageUrl}
        style={[carouselStyles.carouselImage, { backgroundColor: mediaBackgroundColor }]}
        contentFit="cover"
        contentPosition="center"
        allowDownscaling={!(Platform.OS === 'android' && large)}
        cachePolicy="memory-disk"
        priority="high"
        placeholderBlurhash={imageInfo.blurhash}
        recyclingKey={imageUrl}
        onError={onImageReady}
        onDisplay={onImageReady}
      />
    );
  }

  return (
    <View
      style={[
        carouselStyles.carouselImage,
        carouselStyles.carouselPlaceholder,
        { backgroundColor: mediaBackgroundColor },
      ]}
    >
      <IconSymbol name="video.fill" size={48} color="#FFFFFF" />
    </View>
  );
}

type CarouselOverlayProps = {
  imageInfo?: CarouselImageInfo;
  item: MediaItem;
  showLogo: boolean;
  hasPagination: boolean;
};

function CarouselBadge({ label, outlined = false }: { label: string; outlined?: boolean }) {
  const theme = useAppTheme();
  const isIOS = Platform.OS === 'ios';

  return (
    <GlassCard
      colorScheme="dark"
      fallbackBackgroundColor={outlined ? 'transparent' : 'rgba(255,255,255,0.2)'}
      radius={isIOS ? 999 : 6}
      style={[
        carouselStyles.cardTag,
        isIOS && carouselStyles.cardTagGlass,
        !isIOS && outlined && carouselStyles.cardTagOutline,
      ]}
      useGlassEffect={isIOS}
    >
      <ThemedText style={[theme.typography.caption, carouselStyles.cardTagText]}>
        {label}
      </ThemedText>
    </GlassCard>
  );
}

export function CarouselOverlay({
  imageInfo,
  item,
  showLogo,
  hasPagination,
}: CarouselOverlayProps) {
  const { t: tr } = useTranslation();
  const theme = useAppTheme();
  const title = getCarouselItemTitle(item);
  const logoUrl = showLogo ? imageInfo?.logoImageUrl : undefined;
  const typeLabel =
    item.type === 'Movie' ? tr('media.movies') : item.type === 'Series' ? tr('media.series') : null;
  const titleFallback = (
    <ThemedText
      style={[theme.typography.title3, carouselStyles.cardTitle]}
      numberOfLines={1}
      ellipsizeMode="tail"
    >
      {title}
    </ThemedText>
  );

  return (
    <View
      pointerEvents="none"
      style={[carouselStyles.bottomOverlay, hasPagination && carouselStyles.overlayWithPagination]}
    >
      <View style={carouselStyles.cardInner}>
        <View style={carouselStyles.titleBounds}>
          {logoUrl ? (
            <ItemImage
              uri={logoUrl}
              style={carouselStyles.cardLogo}
              contentFit="contain"
              contentPosition="left center"
              cachePolicy="memory-disk"
              recyclingKey={logoUrl}
              fallback={titleFallback}
            />
          ) : (
            titleFallback
          )}
        </View>

        <View style={carouselStyles.cardMetaRow}>
          {!!imageInfo?.serverName && (
            <ThemedText
              style={[theme.typography.footnote, carouselStyles.cardMeta]}
              numberOfLines={1}
            >
              {imageInfo.serverName}
            </ThemedText>
          )}
          {typeLabel && <CarouselBadge label={typeLabel} />}
          {!!item.productionYear && (
            <ThemedText style={[theme.typography.footnote, carouselStyles.cardMeta]}>
              {item.productionYear}
            </ThemedText>
          )}
          {item.communityRating != null && (
            <ThemedText style={[theme.typography.footnote, carouselStyles.cardMeta]}>
              ★ {formatRating(item.communityRating)}
            </ThemedText>
          )}
          {!!item.officialRating && <CarouselBadge label={item.officialRating} outlined />}
        </View>
      </View>
    </View>
  );
}

export function CarouselGradientScrim() {
  return (
    <VerticalGradient
      colors={['transparent', 'rgba(0,0,0,0.78)']}
      locations={[0.42, 1]}
      style={carouselStyles.gradientScrim}
      pointerEvents="none"
    />
  );
}

export function useCarouselArtwork(
  items: MediaItem[],
  currentAdapter: MediaAdapter,
  getItemSource: GetMediaItemSource | undefined,
  showLogo: boolean,
  showServerSource: boolean,
) {
  return useMemo(() => {
    return items.map((item, index) => {
      const source = getItemSource?.(item);
      const mediaAdapter = source?.adapter ?? currentAdapter;
      const imageInfo = mediaAdapter.getImageInfo({
        item,
        opts: {
          preferBackdrop: true,
          preferThumb: true,
          width: HOME_CAROUSEL_IMAGE_WIDTHS.hero,
        },
      });
      const atmosphereImageInfo = mediaAdapter.getImageInfo({
        item,
        opts: {
          preferBackdrop: true,
          preferThumb: true,
          width: HOME_CAROUSEL_IMAGE_WIDTHS.atmosphere,
        },
      });
      const hasLogo = !!(
        item.imageTags?.Logo ||
        (item.parentLogoImageTag && item.parentLogoItemId)
      );
      const logoImageInfo =
        showLogo && hasLogo
          ? mediaAdapter.getImageInfo({
              item,
              opts: { preferLogo: true, width: 400 },
            })
          : null;
      return {
        key: getItemSource ? getSourcedMediaKey(item, source) : getCarouselItemKey(item, index),
        atmosphere: {
          blurhash: atmosphereImageInfo.blurhash ?? imageInfo.blurhash,
          imageUrl: atmosphereImageInfo.url || imageInfo.url,
        },
        serverName: showServerSource ? source?.server.name : undefined,
        imageUrl: imageInfo.url,
        blurhash: imageInfo.blurhash,
        logoImageUrl: logoImageInfo?.url,
      };
    });
  }, [items, currentAdapter, getItemSource, showLogo, showServerSource]);
}

export const CAROUSEL_AUTO_INTERVAL_MS = 10 * 1000;
const CAROUSEL_OVERLAY_LEFT_INSET = 24;
const CAROUSEL_OVERLAY_RIGHT_INSET = 20;

const TEXT_SHADOW = {
  textShadowColor: 'rgba(0, 0, 0, 0.75)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 4,
};

export const carouselStyles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  gestureSurface: {
    flex: 1,
  },
  carouselImage: {
    width: '100%',
    height: '100%',
  },
  carouselPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  revealClip: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    zIndex: 2,
  },
  revealImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  overlayFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 4,
  },
  gradientScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 3,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: CAROUSEL_OVERLAY_LEFT_INSET,
    right: CAROUSEL_OVERLAY_RIGHT_INSET,
    paddingBottom: 16,
    justifyContent: 'flex-end',
  },
  overlayWithPagination: {
    paddingBottom: 16 + 7 + 12,
  },
  cardInner: {
    gap: 8,
  },
  titleBounds: {
    width: '100%',
    minWidth: 0,
  },
  cardTitle: {
    // Poster overlays always need light text, independent of Material's onPrimary color.
    color: '#FFFFFF',
    letterSpacing: 0,
    minWidth: 0,
    width: '100%',
    flexShrink: 1,
    ...TEXT_SHADOW,
  },
  cardLogo: {
    height: 56,
    width: '70%',
    alignSelf: 'flex-start',
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    width: '100%',
    minWidth: 0,
  },
  cardMeta: {
    color: 'rgba(255,255,255,0.85)',
    ...TEXT_SHADOW,
  },
  cardTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cardTagGlass: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  cardTagOutline: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  cardTagText: {
    color: '#FFFFFF',
    ...TEXT_SHADOW,
  },
  paginationOverlay: {
    position: 'absolute',
    bottom: 16,
    left: CAROUSEL_OVERLAY_LEFT_INSET,
    right: CAROUSEL_OVERLAY_RIGHT_INSET,
    zIndex: 5,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.38)',
  },
  dotActive: {
    width: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
});
