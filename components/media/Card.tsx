import {
  Content,
  Item,
  ItemIcon,
  ItemTitle,
  Root as Menu,
  Trigger,
} from '@/components/ui/ContextMenu';
import { useTracedRouter } from '@/hooks/performance/useTracedRouter';
import { useMediaActions } from '@/hooks/useMediaActions';
import { useMediaAdapter } from '@/hooks/useMediaAdapter';
import { useMediaServers } from '@/lib/contexts/MediaServerContext';
import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { useAppTheme } from '@/lib/theme';
import { ImageUrlInfo } from '@/lib/utils/image';
import { rememberDetailArtwork } from '@/services/media/detailArtwork';
import { MediaItem, MediaServerInfo } from '@/services/media/types';
import {
  getMediaUnplayedItemCount,
  isMediaItemPlayed,
  supportsMediaPlayedState,
} from '@/services/media/watchState';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models';
import { useQueryClient } from '@tanstack/react-query';
import { BlurTargetView, BlurView } from 'expo-blur';
import React, { useCallback, useMemo, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  type GestureResponderEvent,
} from 'react-native';

import { ItemImage } from '../ItemImage';
import { CoverFrame } from '../ui/CoverFrame';
import { ShadowedGlassCard } from '../ui/GlassCard';
import { IconSymbol } from '../ui/IconSymbol';
import {
  formatUnplayedCount,
  getCardWatchStatusSuffix,
  getEpisodeCardRoute,
  getImagePreferenceOptions,
  getSeriesCardRoute,
  getSubtitle,
} from './cardHelpers';
import type { MediaItemSource } from './mediaSource';
import { ServerSourceLabel } from './ServerSourceLabel';

export { getSubtitle } from './cardHelpers';

const playButtonSize = isMacCatalyst ? 56 : 48;

const CARD_CONTEXT_MENU_IOS_PROPS = {
  shouldPreventLongPressGestureFromPropagating: false,
} as const;

type CardActionMenuRootProps = React.ComponentProps<typeof Menu> & {
  __unsafeIosProps?: typeof CARD_CONTEXT_MENU_IOS_PROPS;
};

const CardActionMenuRoot = Menu as React.ComponentType<CardActionMenuRootProps>;

function consumeCardLongPress() {
  // The native menu handles the long press. Registering this callback makes
  // Pressability consume its release instead of also opening details or playback.
}

function WatchStateIndicator({ item }: { item: MediaItem }) {
  const theme = useAppTheme();
  const unplayedItemCount = getMediaUnplayedItemCount(item);
  if (unplayedItemCount === null && !isMediaItemPlayed(item)) return null;

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.playedOverlay, { backgroundColor: theme.colors.tint }]}
    >
      {unplayedItemCount !== null ? (
        <Text
          maxFontSizeMultiplier={1.2}
          style={[styles.unplayedCount, { color: theme.colors.inverseText }]}
        >
          {formatUnplayedCount(unplayedItemCount)}
        </Text>
      ) : (
        <IconSymbol name="checkmark" size={14} weight="semibold" color={theme.colors.inverseText} />
      )}
    </View>
  );
}

function CardActionMenu({
  item,
  actionServer,
  children,
  onViewDetails,
}: {
  item: MediaItem;
  actionServer?: MediaServerInfo;
  children: React.ReactNode;
  onViewDetails?: () => void;
}) {
  const { t: tr } = useTranslation();
  const {
    currentUserData,
    handlePlay,
    handleAddToFavorites,
    handleMarkAsWatched,
    handleMarkAsUnwatched,
  } = useMediaActions(item, actionServer);
  const isPlayed = isMediaItemPlayed(item, currentUserData);

  return (
    <CardActionMenuRoot __unsafeIosProps={CARD_CONTEXT_MENU_IOS_PROPS}>
      <Trigger>{children}</Trigger>
      <Content>
        <Item key="play" onSelect={handlePlay}>
          <ItemIcon ios={{ name: 'play.circle' }} />
          <ItemTitle>{tr('player.play')}</ItemTitle>
        </Item>
        {onViewDetails && (
          <Item key="viewDetails" onSelect={onViewDetails}>
            <ItemIcon ios={{ name: 'info.circle' }} />
            <ItemTitle>{tr('media.viewDetails')}</ItemTitle>
          </Item>
        )}
        <Item key="addToFavorites" onSelect={handleAddToFavorites}>
          <ItemIcon ios={{ name: 'heart' }} />
          <ItemTitle>{tr('media.addFavorite')}</ItemTitle>
        </Item>
        {supportsMediaPlayedState(item) ? (
          <Item
            key={isPlayed ? 'markAsUnwatched' : 'markAsWatched'}
            onSelect={isPlayed ? handleMarkAsUnwatched : handleMarkAsWatched}
          >
            <ItemIcon ios={{ name: isPlayed ? 'eye.slash' : 'eye' }} />
            <ItemTitle>{isPlayed ? tr('media.markUnwatched') : tr('media.markWatched')}</ItemTitle>
          </Item>
        ) : null}
      </Content>
    </CardActionMenuRoot>
  );
}

export const EpisodeCard = React.memo(function EpisodeCard({
  item,
  style,
  hideText,
  hideSeriesName = false,
  imgType = 'Thumb',
  imgInfo,
  onPress,
  disabled = false,
  selected,
  showPlayButton = false,
  actionServer: actionServerProp,
  source,
  showServerSource = true,
}: {
  item: MediaItem;
  style?: StyleProp<ViewStyle>;
  hideText?: boolean;
  hideSeriesName?: boolean;
  imgType?: ImageType;
  imgInfo?: ImageUrlInfo;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  showPlayButton?: boolean;
  actionServer?: MediaServerInfo;
  source?: MediaItemSource;
  showServerSource?: boolean;
}) {
  const { t: tr } = useTranslation();
  const router = useTracedRouter('episode-card');
  const blurTarget = useRef<View>(null);
  const queryClient = useQueryClient();
  const { currentServer, setCurrentServer } = useMediaServers();
  const theme = useAppTheme();

  const currentAdapter = useMediaAdapter();
  const mediaAdapter = source?.adapter ?? currentAdapter;
  const actionServer = actionServerProp ?? source?.server;

  const imageInfo = useMemo(
    () =>
      imgInfo ??
      mediaAdapter.getImageInfo({
        item,
        opts: getImagePreferenceOptions(imgType, 'landscape'),
      }),
    [imgInfo, mediaAdapter, item, imgType],
  );

  const imageUrl = imageInfo.url;

  const openDetails = useCallback(() => {
    const route = getEpisodeCardRoute(item);
    if (route) {
      rememberDetailArtwork({
        client: queryClient,
        server: actionServer ?? currentServer,
        adapter: mediaAdapter,
        item,
        targetItemId: item.id,
      });
      if (actionServer && actionServer.id !== currentServer?.id) setCurrentServer(actionServer);
      router.push(route);
    }
  }, [actionServer, currentServer, item, mediaAdapter, queryClient, router, setCurrentServer]);

  const handlePlay = useCallback(
    (event?: GestureResponderEvent) => {
      event?.stopPropagation();
      if (!item.id) return;
      if (actionServer && actionServer.id !== currentServer?.id) setCurrentServer(actionServer);
      router.push({
        pathname: '/player',
        params: { itemId: item.id },
      });
    },
    [actionServer, currentServer?.id, item.id, router, setCurrentServer],
  );

  const currentUserData = item.userData;
  const rawPlayedPercentage = currentUserData?.playedPercentage;
  const playedPercentage =
    typeof rawPlayedPercentage === 'number' && Number.isFinite(rawPlayedPercentage)
      ? Math.max(0, Math.min(100, rawPlayedPercentage))
      : undefined;

  const itemTitle =
    (hideSeriesName ? getSubtitle(item) : item.seriesName || item.name) || tr('media.untitled');

  return (
    <CardActionMenu item={item} actionServer={actionServer}>
      <View style={[styles.card, { width: 200 }, style]}>
        <ShadowedGlassCard radius={12} surface="transparent">
          <CoverFrame aspectRatio={16 / 9} radius={14}>
            <BlurTargetView ref={blurTarget} style={StyleSheet.absoluteFill}>
              <ItemImage
                uri={imageUrl}
                style={[styles.cover, { backgroundColor: theme.colors.surfaceMuted }]}
                placeholderBlurhash={imageInfo.blurhash}
                cachePolicy="memory-disk"
                contentFit="cover"
              />
            </BlurTargetView>
            {showPlayButton && (
              <BlurView
                intensity={36}
                tint="systemUltraThinMaterialDark"
                blurMethod="dimezisBlurViewSdk31Plus"
                blurTarget={blurTarget}
                blurReductionFactor={2}
                style={styles.playButton}
                pointerEvents="none"
              >
                <View style={styles.playButtonInner}>
                  <Ionicons name="play" size={isMacCatalyst ? 34 : 27} color="#fff" />
                </View>
              </BlurView>
            )}
            <WatchStateIndicator item={item} />
            {playedPercentage !== undefined && playedPercentage > 0 && playedPercentage < 100 && (
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${playedPercentage}%` }]} />
              </View>
            )}
          </CoverFrame>
          {!hideText && (
            <View style={styles.cardCopy}>
              <Text
                style={[
                  theme.typography.bodyEmphasized,
                  styles.cardTitle,
                  { color: theme.colors.text },
                ]}
                numberOfLines={1}
              >
                {itemTitle}
              </Text>
              {!hideSeriesName ? (
                <Text
                  style={[
                    theme.typography.footnote,
                    styles.subtitle,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {getSubtitle(item)}
                </Text>
              ) : null}
              {showServerSource && source ? <ServerSourceLabel name={source.server.name} /> : null}
            </View>
          )}
        </ShadowedGlassCard>
        <Pressable
          accessibilityLabel={tr('media.openItemWithStatus', {
            itemTitle: itemTitle,
            value: getCardWatchStatusSuffix(item),
          })}
          accessibilityRole="button"
          accessibilityState={{ disabled, selected }}
          disabled={disabled}
          onLongPress={Platform.OS === 'ios' ? consumeCardLongPress : undefined}
          onPress={onPress || openDetails}
          style={StyleSheet.absoluteFill}
        />
        {showPlayButton ? (
          <View pointerEvents="box-none" style={styles.playButtonLayer}>
            <Pressable
              accessibilityLabel={tr('player.playItem', { itemTitle: itemTitle })}
              accessibilityRole="button"
              disabled={disabled}
              onLongPress={Platform.OS === 'ios' ? consumeCardLongPress : undefined}
              onPress={handlePlay}
              style={({ pressed }) => [
                styles.playButtonHitTarget,
                pressed && styles.playButtonPressed,
              ]}
            />
          </View>
        ) : null}
      </View>
    </CardActionMenu>
  );
});

export const SeriesCard = React.memo(function SeriesCard({
  item,
  style,
  imgType = 'Primary',
  imgInfo,
  hideSubtitle = false,
  onPress,
  actionServer: actionServerProp,
  source,
  showServerSource = true,
}: {
  item: MediaItem;
  style?: StyleProp<ViewStyle>;
  imgType?: ImageType;
  imgInfo?: ImageUrlInfo;
  hideSubtitle?: boolean;
  onPress?: () => void;
  actionServer?: MediaServerInfo;
  source?: MediaItemSource;
  showServerSource?: boolean;
}) {
  const { t: tr } = useTranslation();
  const theme = useAppTheme();
  const router = useTracedRouter('series-card');
  const queryClient = useQueryClient();
  const { currentServer, setCurrentServer } = useMediaServers();

  const currentAdapter = useMediaAdapter();
  const mediaAdapter = source?.adapter ?? currentAdapter;
  const actionServer = actionServerProp ?? source?.server;

  const imageInfo = useMemo(
    () =>
      imgInfo ??
      mediaAdapter.getImageInfo({
        item,
        opts: getImagePreferenceOptions(imgType),
      }),
    [imgInfo, mediaAdapter, item, imgType],
  );

  const imageUrl = imageInfo.url;
  const itemTitle = item.seriesName || item.name || tr('media.untitled');

  const openDetails = useCallback(() => {
    if (onPress) {
      onPress();
      return;
    }

    const route = getSeriesCardRoute(item);
    if (route) {
      rememberDetailArtwork({
        client: queryClient,
        server: actionServer ?? currentServer,
        adapter: mediaAdapter,
        item,
        targetItemId: route.pathname === '/episode' ? route.params.episodeId : route.params.id,
      });
      if (actionServer && actionServer.id !== currentServer?.id) setCurrentServer(actionServer);
      router.push(route);
    } else {
      console.warn('Unknown type:', item.type);
    }
  }, [
    actionServer,
    currentServer,
    item,
    mediaAdapter,
    onPress,
    queryClient,
    router,
    setCurrentServer,
  ]);

  const card = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('media.openItemWithStatus', {
        itemTitle,
        value: getCardWatchStatusSuffix(item),
      })}
      style={[styles.card, { width: 120 }, style]}
      onLongPress={Platform.OS === 'ios' ? consumeCardLongPress : undefined}
      onPress={openDetails}
    >
      <ShadowedGlassCard radius={12} surface="transparent">
        <CoverFrame aspectRatio={2 / 3} radius={14}>
          <ItemImage
            uri={imageUrl}
            style={[styles.posterCover, { backgroundColor: theme.colors.surfaceMuted }]}
            placeholderBlurhash={imageInfo.blurhash}
            cachePolicy="memory-disk"
            contentFit="cover"
          />
          <WatchStateIndicator item={item} />
        </CoverFrame>
        <View style={styles.cardCopy}>
          <Text
            style={[
              theme.typography.bodyEmphasized,
              styles.cardTitle,
              { color: theme.colors.text },
            ]}
            numberOfLines={1}
          >
            {hideSubtitle ? item.name : item.seriesName || item.name || tr('media.untitled')}
          </Text>
          {!hideSubtitle && (
            <Text
              style={[
                theme.typography.footnote,
                styles.subtitle,
                { color: theme.colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {getSubtitle(item)}
            </Text>
          )}
          {showServerSource && source ? <ServerSourceLabel name={source.server.name} /> : null}
        </View>
      </ShadowedGlassCard>
    </Pressable>
  );

  return (
    <CardActionMenu item={item} actionServer={actionServer} onViewDetails={openDetails}>
      {card}
    </CardActionMenu>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'transparent',
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  posterCover: {
    width: '100%',
    height: '100%',
  },
  progressTrack: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    right: 10,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.3)',
    overflow: 'hidden',
    zIndex: 1,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#fff',
  },
  playedOverlay: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 22,
    paddingHorizontal: 4,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  unplayedCount: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  playButton: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
    width: playButtonSize,
    height: playButtonSize,
    borderRadius: 999,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(20,20,20,0.16)',
    overflow: 'hidden',
    zIndex: 3,
  },
  playButtonInner: {
    width: playButtonSize,
    height: playButtonSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButtonLayer: {
    alignItems: 'center',
    aspectRatio: 16 / 9,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 4,
  },
  playButtonHitTarget: {
    borderCurve: 'continuous',
    borderRadius: 999,
    height: playButtonSize,
    width: playButtonSize,
  },
  playButtonPressed: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  cardCopy: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 2,
  },
  cardTitle: {
    fontSize: 14,
    lineHeight: 19,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
});
