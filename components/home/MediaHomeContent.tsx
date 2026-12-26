import { useCarouselHeaderLayers } from '@/components/home/CarouselHeader';
import { HomeAtmosphereScrollView } from '@/components/home/HomeAtmosphereScrollView';
import type { GetMediaItemSource } from '@/components/media/mediaSource';
import { Section } from '@/components/media/Section';
import { nativeStatusBarOptions } from '@/components/navigation/nativeStackConfig';
import PageScrollView from '@/components/PageScrollView';
import { SafeAreaRefreshControl } from '@/components/ui/SafeAreaRefreshControl';
import { UserViewSection } from '@/components/user-view/UserViewSection';
import { useContentDimensions, useLargeContentLayout } from '@/hooks/useContentDimensions';
import type { HomeSectionWithStatus } from '@/hooks/useHomeSections';
import { useAppTheme, useMediaHeroHeight } from '@/lib/theme';
import type { MediaItem } from '@/services/media/types';
import { Stack } from 'expo-router';
import { useHeaderHeight, useIsFocused } from 'expo-router/react-navigation';
import { useCallback, useState, type PropsWithChildren } from 'react';
import { Platform, View, type LayoutChangeEvent, type ScrollViewProps } from 'react-native';

export type MediaHomeSection = HomeSectionWithStatus & { onViewAll?: () => void };

type HomeCarouselProps = {
  isCarouselLoading: boolean;
  getItemSource?: GetMediaItemSource;
  showServerSource?: boolean;
};

function CarouselScrollView({
  carouselItems,
  isCarouselLoading,
  getItemSource,
  showServerSource,
  refreshControl,
  children,
}: PropsWithChildren<
  HomeCarouselProps & {
    carouselItems: MediaItem[];
    refreshControl: ScrollViewProps['refreshControl'];
  }
>) {
  const theme = useAppTheme();
  const phoneCarouselHeight = useMediaHeroHeight();
  const window = useContentDimensions();
  const tablet = useLargeContentLayout();
  const [viewportHeight, setViewportHeight] = useState(window.height);
  const measureViewport = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    setViewportHeight(layout.height);
  }, []);
  const carouselHeight = tablet
    ? Math.round(Math.min(400, Math.max(220, window.width * 0.45), viewportHeight * 0.48))
    : phoneCarouselHeight;
  const isFocused = useIsFocused();
  const { backgroundImageInfo, backgroundLayers, headerImage, headerOverlay } =
    useCarouselHeaderLayers({
      items: carouselItems,
      height: carouselHeight,
      width: tablet ? window.width : undefined,
      isFocused,
      isLoading: isCarouselLoading,
      showLogo: true,
      getItemSource,
      showServerSource,
      withBackdrop: true,
    });

  return (
    <HomeAtmosphereScrollView
      onLayout={tablet ? measureViewport : undefined}
      backgroundColor={theme.colors.background}
      contentStyle={{ gap: theme.spacing.xs, paddingBottom: theme.spacing.lg }}
      headerFadeMode="mask"
      headerHeight={carouselHeight}
      headerImage={headerImage}
      headerOverlay={headerOverlay}
      imageInfo={backgroundImageInfo}
      atmosphereImageLayers={backgroundLayers}
      isDark={theme.isDark}
      refreshControl={refreshControl}
    >
      {children}
    </HomeAtmosphereScrollView>
  );
}

/** A null carousel disables the artwork, including its gestures, prefetch and timer. */
export function MediaHomeContent({
  carouselItems,
  isCarouselLoading,
  sections,
  getItemSource,
  showServerSource = true,
  refreshing = false,
  onRefresh,
  notice,
}: HomeCarouselProps & {
  carouselItems: MediaItem[] | null;
  sections: MediaHomeSection[];
  refreshing?: boolean;
  onRefresh?: () => void;
  notice?: React.ReactNode;
}) {
  const theme = useAppTheme();
  const headerHeight = useHeaderHeight();
  const refreshControl = onRefresh ? (
    <SafeAreaRefreshControl
      underStatusBar={carouselItems !== null}
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={theme.colors.tint}
    />
  ) : undefined;
  const content = (
    <View
      removeClippedSubviews={Platform.OS === 'android'}
      style={{ position: 'relative', gap: theme.spacing.lg, marginTop: theme.spacing.md }}
    >
      {notice}
      {sections.map((section) => {
        if (section.type === 'userview') {
          return (
            <UserViewSection
              key={section.key}
              title={section.title}
              userView={section.items}
              isLoading={section.isLoading}
              getItemSource={getItemSource}
              showServerSource={showServerSource}
            />
          );
        }
        if (!section.isLoading && section.items.length === 0) return null;
        return (
          <Section
            key={section.key}
            title={section.title}
            onViewAll={section.onViewAll}
            items={section.items}
            isLoading={section.isLoading}
            type={section.type === 'latest' ? 'series' : 'episode'}
            getItemSource={getItemSource}
            showServerSource={showServerSource}
          />
        );
      })}
    </View>
  );

  if (carouselItems === null) {
    return (
      <PageScrollView
        style={Platform.OS === 'android' ? { marginTop: headerHeight } : undefined}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        {Platform.OS === 'android' && (
          <Stack.Screen options={nativeStatusBarOptions(theme.isDark)} />
        )}
        {content}
      </PageScrollView>
    );
  }

  return (
    <CarouselScrollView
      carouselItems={carouselItems}
      isCarouselLoading={isCarouselLoading}
      getItemSource={getItemSource}
      showServerSource={showServerSource}
      refreshControl={refreshControl}
    >
      {content}
    </CarouselScrollView>
  );
}
