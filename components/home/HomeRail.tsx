import { EpisodeCard, SeriesCard } from '@/components/media/Card';
import { getSourcedMediaKey, type GetMediaItemSource } from '@/components/media/mediaSource';
import { SkeletonCard, SkeletonSectionHeader } from '@/components/ui/Skeleton';
import { UserViewCard } from '@/components/user-view/UserViewCard';
import { useContentDimensions } from '@/hooks/useContentDimensions';
import type { HomeSectionWithStatus } from '@/hooks/useHomeSections';
import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { useAppTheme } from '@/lib/theme';
import type { MediaItem } from '@/services/media/types';
import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useCallback, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type ListRenderItem } from 'react-native';

import { getHomeRailLayout, type HomeRailType } from './homePerformanceConfig';

type HomeRailProps = Pick<HomeSectionWithStatus, 'title' | 'type' | 'items' | 'isLoading'> & {
  onViewAll?: () => void;
  getItemSource?: GetMediaItemSource;
  showServerSource?: boolean;
};

function cardTypeForSection(type: HomeRailProps['type']): HomeRailType {
  if (type === 'userview') return 'userView';
  if (type === 'latest') return 'series';
  return 'episode';
}

export const HomeRail = memo(function HomeRail({
  title,
  onViewAll,
  items,
  isLoading,
  type,
  getItemSource,
  showServerSource = true,
}: HomeRailProps) {
  const { t: tr } = useTranslation();
  const theme = useAppTheme();
  const { width: viewportWidth } = useContentDimensions();
  const { md: gap, page: horizontalPadding } = theme.spacing;
  const cardType = cardTypeForSection(type);
  const { cardWidth, listProps } = getHomeRailLayout({
    type: cardType,
    desktop: isMacCatalyst,
    gap,
    horizontalPadding,
    viewportWidth,
  });
  const cardStyle = useMemo(() => ({ width: cardWidth }), [cardWidth]);
  const data = useMemo(
    () => (isLoading ? Array<null>(listProps.initialNumToRender).fill(null) : items),
    [isLoading, items, listProps.initialNumToRender],
  );
  const renderItem: ListRenderItem<MediaItem | null> = useCallback(
    ({ item }) => {
      if (!item) return <SkeletonCard type={cardType} width={cardStyle.width} />;
      const props = { item, source: getItemSource?.(item), showServerSource };
      switch (cardType) {
        case 'userView':
          return <UserViewCard {...props} width={cardStyle.width} />;
        case 'series':
          return <SeriesCard {...props} style={cardStyle} />;
        case 'episode':
          return <EpisodeCard {...props} style={cardStyle} showPlayButton />;
      }
    },
    [cardStyle, cardType, getItemSource, showServerSource],
  );

  if (!isLoading && items.length === 0) {
    if (cardType !== 'userView') return null;
    return (
      <Text
        style={[
          theme.typography.footnote,
          styles.empty,
          { color: theme.colors.textSecondary, paddingHorizontal: horizontalPadding },
        ]}
      >
        {tr('media.noContent')}
      </Text>
    );
  }

  return (
    <View>
      {isLoading ? (
        cardType !== 'userView' && <SkeletonSectionHeader />
      ) : (
        <Pressable
          disabled={!onViewAll}
          accessibilityRole={onViewAll ? 'button' : 'header'}
          accessibilityLabel={onViewAll ? tr('common.viewAllTitle', { title }) : title}
          onPress={onViewAll}
          style={[styles.header, { paddingHorizontal: horizontalPadding, marginBottom: gap }]}
        >
          <Text
            style={[theme.typography.title3, styles.title, { color: theme.colors.text }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {onViewAll && (
            <Ionicons name="chevron-forward" size={theme.sizes.iconMd} color={theme.colors.text} />
          )}
        </Pressable>
      )}
      <FlatList<MediaItem | null>
        {...listProps}
        data={data}
        horizontal
        removeClippedSubviews={false}
        showsHorizontalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[styles.content, { gap, paddingHorizontal: horizontalPadding }]}
        renderItem={renderItem}
        keyExtractor={(item, index) =>
          item
            ? (getSourcedMediaKey(item, getItemSource?.(item)) ?? String(index))
            : `skeleton-${index}`
        }
      />
    </View>
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, marginRight: 12 },
  empty: { marginBottom: 2, textAlign: 'center' },
  list: { marginBottom: -8, overflow: 'visible' },
  content: { paddingTop: 10, paddingBottom: 26, overflow: 'visible' },
});
