import { HomeAtmosphereScrollView } from '@/components/home/HomeAtmosphereScrollView';
import {
  HeaderButton,
  HeaderMenu,
  HeaderMenuAction,
  HeaderToolbar,
} from '@/components/navigation/HeaderToolbar';
import { DETAIL_TOOLBAR_STATES } from '@/components/navigation/nativeHeaderModel';
import {
  DETAIL_MORE_MENU_ICONS,
  getNativeToolbarIcon,
} from '@/components/navigation/nativeToolbarIcons';
import { VerticalGradient } from '@/components/ui/VerticalGradient';
import { useContentDimensions, useLargeContentLayout } from '@/hooks/useContentDimensions';
import { DetailBundle, useDetailBundle } from '@/hooks/useDetailBundle';
import { useMediaAdapter } from '@/hooks/useMediaAdapter';
import useRefresh from '@/hooks/useRefresh';
import { useMediaServers } from '@/lib/contexts/MediaServerContext';
import { useTranslation } from '@/lib/i18n';
import { useAppTheme, useMediaHeroHeight } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { detailArtworkQueryOptions, getDetailArtwork } from '@/services/media/detailArtwork';
import { mediaQueryKeys } from '@/services/media/queryKeys';
import { itemDetailQueryOptions } from '@/services/media/queryOptions';
import type { MediaItem } from '@/services/media/types';
import { useQuery, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';

import { ItemImage } from '../ItemImage';
import { SafeAreaRefreshControl } from '../ui/SafeAreaRefreshControl';
import { detailViewStyles } from './common';
import { DetailSectionsProvider } from './DeferredDetailSections';
import { getDetailExternalInfo } from './detailExternalLinks';
import { DetailRequestState } from './DetailRequestState';
import {
  resolveDetailToolbarState,
  withDetailToolbarOverride,
  type DetailToolbarOverrides,
} from './detailToolbarState';
import { DetailViewProvider, useDetailView } from './DetailViewContext';
import { MovieModeContent } from './movie';
import { SeriesModeContent } from './series';

export type DetailViewProps = {
  itemId: string;
  mode: 'series' | 'movie' | 'episode';
  query: UseQueryResult<DetailBundle, Error>;
  episodeId?: string;
  initialEpisode?: MediaItem;
  seasonId?: string;
};

function DetailViewContent({
  itemId,
  mode,
  query,
  episodeId,
  initialEpisode,
  seasonId,
}: DetailViewProps) {
  const { t: tr } = useTranslation();
  const { currentServer } = useMediaServers();
  const queryClient = useQueryClient();
  const theme = useAppTheme();
  const backgroundColor = theme.colors.background;
  const textColor = theme.colors.text;
  const { setItem, selectedItem } = useDetailView();
  const { data: previewArtwork } = useQuery(
    detailArtworkQueryOptions(currentServer, episodeId ?? initialEpisode?.id ?? itemId),
  );

  const [toolbarOverrides, setToolbarOverrides] = useState<DetailToolbarOverrides>({});
  const [pendingFavoriteItemIds, setPendingFavoriteItemIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const { data: bundle, isLoading, isError, refetch } = query;

  const window = useContentDimensions();
  const tablet = useLargeContentLayout();
  const [viewportHeight, setViewportHeight] = useState(window.height);
  const windowWidth = window.width;
  const phoneHeaderHeight = useMediaHeroHeight();
  const headerHeight = tablet
    ? Math.round(Math.max(260, Math.min(window.width * 0.5625, viewportHeight * 0.52)))
    : phoneHeaderHeight;
  const detailLogoWidth = Math.min(windowWidth * 0.72, 300);

  const mediaAdapter = useMediaAdapter();
  const linkedEpisode = useQuery(
    itemDetailQueryOptions({ adapter: mediaAdapter, currentServer, itemId: episodeId }),
  );
  const requestedEpisode = initialEpisode ?? linkedEpisode.data;
  const episodeToSelect =
    requestedEpisode?.type === 'Episode' &&
    (mode === 'episode' || !requestedEpisode.seriesId || requestedEpisode.seriesId === itemId)
      ? requestedEpisode
      : undefined;

  const item = bundle?.item;
  const people = useMemo(() => (item?.people ?? []).slice(0, 20), [item?.people]);
  const currentItem = mode === 'episode' ? selectedItem : item;
  const currentItemId = currentItem?.id;
  const parentSeriesId =
    currentItem?.type === 'Episode' || currentItem?.type === 'Season'
      ? currentItem.seriesId || (currentItem.type === 'Season' ? currentItem.parentId : undefined)
      : undefined;
  const seriesQuery = useQuery({
    ...itemDetailQueryOptions({
      adapter: mediaAdapter,
      currentServer,
      itemId: parentSeriesId,
    }),
    staleTime: 10 * 60 * 1000,
  });
  const externalInfo = useMemo(
    () => (currentItem ? getDetailExternalInfo(currentItem, seriesQuery.data) : undefined),
    [currentItem, seriesQuery.data],
  );
  const { isFavorite } = resolveDetailToolbarState({
    itemId: currentItemId,
    itemIsFavorite: !!currentItem?.userData?.isFavorite,
    itemIsWatched: !!currentItem?.userData?.played,
    overrides: toolbarOverrides,
  });
  const isFavoritePending = !!currentItemId && pendingFavoriteItemIds.has(currentItemId);
  const seasons = bundle?.seasons ?? [];
  const nextUpItems = bundle?.nextUpItems ?? [];
  const episodes = bundle?.episodes ?? [];
  const similarShows = bundle?.similarShows ?? [];
  const similarMovies = bundle?.similarMovies ?? [];
  const currentServerId = currentServer?.id;

  const { refreshing, onRefresh } = useRefresh(refetch, [itemId]);
  // Android wraps the scroll view in SwipeRefreshLayout. Keep that wrapper
  // mounted while loading so resolving the query doesn't remount the artwork.
  const refreshControl = (
    <SafeAreaRefreshControl
      underStatusBar
      enabled={!isLoading && !!item}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );

  const markCurrentServerMediaStale = useCallback(() => {
    if (!currentServerId) return;
    void queryClient.invalidateQueries({
      queryKey: mediaQueryKeys.server(currentServerId),
      refetchType: 'none',
    });
  }, [currentServerId, queryClient]);

  useEffect(() => {
    if (!item) return;
    setItem?.(item);
  }, [item, setItem]);

  const handleToggleFavorite = useCallback(async () => {
    const actionItemId = currentItemId;
    const userId = currentServer?.userId;
    if (!userId || !actionItemId || pendingFavoriteItemIds.has(actionItemId)) return;

    const nextIsFavorite = !isFavorite;
    setPendingFavoriteItemIds((pendingIds) => new Set(pendingIds).add(actionItemId));
    try {
      if (nextIsFavorite) {
        await mediaAdapter.addFavoriteItem({ userId, itemId: actionItemId });
      } else {
        await mediaAdapter.removeFavoriteItem({ userId, itemId: actionItemId });
      }
      setToolbarOverrides((overrides) =>
        withDetailToolbarOverride(overrides, actionItemId, 'favorite', nextIsFavorite),
      );
      markCurrentServerMediaStale();
    } catch (error) {
      console.error('Failed to update favorite', error);
      toast.error(
        nextIsFavorite ? tr('media.addFavoriteFailed') : tr('media.removeFavoriteFailed'),
      );
    } finally {
      setPendingFavoriteItemIds((pendingIds) => {
        const nextPendingIds = new Set(pendingIds);
        nextPendingIds.delete(actionItemId);
        return nextPendingIds;
      });
    }
  }, [
    currentItemId,
    currentServer?.userId,
    isFavorite,
    markCurrentServerMediaStale,
    mediaAdapter,
    pendingFavoriteItemIds,
    tr,
  ]);

  const favoritePresentation = DETAIL_TOOLBAR_STATES.favorite[isFavorite ? 'on' : 'off'];
  const handleOpenExternalLink = useCallback(
    async (url: string) => {
      try {
        await openBrowserAsync(url, { controlsColor: theme.colors.tint });
      } catch {
        toast.error(tr('media.openPageFailed'), { description: tr('fonts.tryAgainLater') });
      }
    },
    [theme.colors.tint, tr],
  );
  const handleShare = useCallback(async () => {
    if (!externalInfo) return;
    try {
      await Share.share(
        Platform.OS === 'ios'
          ? { message: externalInfo.title, url: externalInfo.shareUrl }
          : {
              title: externalInfo.title,
              message: `${externalInfo.title}\n${externalInfo.shareUrl}`,
            },
        {
          subject: externalInfo.title,
          dialogTitle: tr('media.share'),
          tintColor: theme.colors.tint,
        },
      );
    } catch {
      toast.error(tr('media.shareFailed'), { description: tr('fonts.tryAgainLater') });
    }
  }, [externalInfo, theme.colors.tint, tr]);
  const toolbar = (
    <HeaderToolbar key={currentItemId ?? 'loading'} placement="right">
      {currentItemId ? (
        <HeaderButton
          accessibilityLabel={favoritePresentation.label}
          disabled={isFavoritePending}
          icon={getNativeToolbarIcon(
            favoritePresentation.androidDrawable,
            favoritePresentation.iosIcon,
          )}
          onPress={() => void handleToggleFavorite()}
          tintColor={Platform.OS === 'ios' && isFavorite ? theme.colors.danger : textColor}
        >
          {favoritePresentation.label}
        </HeaderButton>
      ) : null}
      {externalInfo ? (
        <HeaderMenu
          accessibilityLabel={tr('media.moreActions')}
          icon={DETAIL_MORE_MENU_ICONS.more}
          tintColor={textColor}
        >
          <HeaderMenu inline>
            {externalInfo.links.map((link) => (
              <HeaderMenuAction
                key={link.provider}
                icon={DETAIL_MORE_MENU_ICONS.external}
                onPress={() => void handleOpenExternalLink(link.url)}
              >
                {link.label}
              </HeaderMenuAction>
            ))}
          </HeaderMenu>
          <HeaderMenuAction icon={DETAIL_MORE_MENU_ICONS.share} onPress={() => void handleShare()}>
            {tr('media.share')}
          </HeaderMenuAction>
        </HeaderMenu>
      ) : null}
    </HeaderToolbar>
  );

  const atmosphereContentStyle = {
    paddingBottom: theme.spacing.lg,
    paddingTop: tablet ? 0 : theme.spacing.lg,
    marginTop: tablet ? -80 : 0,
  };

  const logoImageUrl = useMemo(() => {
    if (!item || !(item.imageTags?.Logo || (item.parentLogoImageTag && item.parentLogoItemId)))
      return undefined;
    return mediaAdapter.getImageInfo({ item, opts: { preferLogo: true, width: 400 } }).url;
  }, [item, mediaAdapter]);

  const artworkItem = (mode === 'episode' ? selectedItem : null) ?? item;
  const artwork = useMemo(
    () => (artworkItem ? getDetailArtwork(mediaAdapter, artworkItem) : previewArtwork),
    [artworkItem, mediaAdapter, previewArtwork],
  );
  const headerImageInfo = artwork?.header;
  const atmosphereImageInfo = {
    imageUrl: artwork?.atmosphere.url || headerImageInfo?.url,
    blurhash: artwork?.atmosphere.blurhash ?? headerImageInfo?.blurhash,
  };
  const headerMedia = (
    <View style={[detailViewStyles.header, { backgroundColor: theme.colors.surfaceMuted }]}>
      <ItemImage
        uri={headerImageInfo?.url}
        style={detailViewStyles.headerMedia}
        placeholderBlurhash={headerImageInfo?.blurhash}
        contentFit="cover"
        allowDownscaling={!(Platform.OS === 'android' && tablet)}
      />
      {!!item && (
        <VerticalGradient
          colors={[theme.colors.mediaScrimSoft, 'rgba(0,0,0,0.16)', theme.colors.mediaScrim]}
          locations={[0, 0.52, 1]}
          pointerEvents="none"
          style={detailViewStyles.headerScrim}
        />
      )}
    </View>
  );

  const renderModeContent = () => {
    const waitingForEpisode = !!episodeId && !linkedEpisode.data;
    if (!item || waitingForEpisode) {
      return (
        <DetailRequestState
          title={previewArtwork?.title}
          mode={mode}
          isError={
            (!item && isError) ||
            (waitingForEpisode && (linkedEpisode.isError || linkedEpisode.isSuccess))
          }
          onRetry={() => {
            if (!item) void refetch();
            if (waitingForEpisode) void linkedEpisode.refetch();
          }}
        />
      );
    }

    if (mode === 'movie') {
      return <MovieModeContent people={people} similarItems={similarMovies} item={item} />;
    }

    return (
      <SeriesModeContent
        seasons={seasons}
        nextUpItems={nextUpItems}
        episodes={episodes}
        initialEpisode={episodeToSelect}
        seasonId={episodeId && !episodeToSelect ? undefined : seasonId}
        people={people}
        similarItems={mode === 'series' ? similarShows : similarMovies}
        item={item}
      />
    );
  };

  return (
    <View style={{ flex: 1 }}>
      {toolbar}
      <HomeAtmosphereScrollView
        onLayout={({ nativeEvent }) => setViewportHeight(nativeEvent.layout.height)}
        backgroundColor={backgroundColor}
        contentStyle={atmosphereContentStyle}
        headerHeight={headerHeight}
        refreshControl={Platform.OS === 'android' || item ? refreshControl : undefined}
        imageInfo={atmosphereImageInfo}
        atmosphereImageTransitionDuration={0}
        isDark={theme.isDark}
        headerImage={headerMedia}
        headerOverlay={
          !tablet && item ? (
            <ItemImage
              uri={logoImageUrl}
              style={[
                detailViewStyles.headerLogo,
                {
                  bottom: theme.spacing.xxxl,
                  left: (windowWidth - detailLogoWidth) / 2,
                  width: detailLogoWidth,
                },
              ]}
              cachePolicy="memory-disk"
              contentFit="contain"
              recyclingKey={logoImageUrl}
              fallback={
                <Text
                  numberOfLines={2}
                  style={[
                    theme.typography.title2,
                    { color: theme.colors.inverseText, textAlign: 'center' },
                  ]}
                >
                  {item.seriesName || item.name}
                </Text>
              }
            />
          ) : null
        }
      >
        <View removeClippedSubviews={Platform.OS === 'android'} style={detailViewStyles.content}>
          {renderModeContent()}
        </View>
      </HomeAtmosphereScrollView>
    </View>
  );
}

export default function DetailView({ itemId, mode, ...rest }: Omit<DetailViewProps, 'query'>) {
  const { currentServer } = useMediaServers();
  const query = useDetailBundle(mode, itemId);
  const initialEpisodeId = rest.episodeId ?? rest.initialEpisode?.id ?? '';
  const detailViewKey = `${currentServer?.id}:${currentServer?.userId}:${mode}:${itemId}:${initialEpisodeId}:${rest.seasonId ?? ''}`;

  return (
    <DetailSectionsProvider key={detailViewKey}>
      <DetailViewProvider itemId={itemId} mode={mode} query={query} {...rest}>
        <DetailViewContent itemId={itemId} mode={mode} query={query} {...rest} />
      </DetailViewProvider>
    </DetailSectionsProvider>
  );
}
