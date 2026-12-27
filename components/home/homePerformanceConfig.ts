import { getMediaRailListConfig } from '@/components/media/railPerformanceConfig';
import { layout } from '@/lib/theme/tokens';

const HOME_RAIL_CARD_WIDTHS = {
  episode: layout.mediaRail.episodeCardWidth,
  series: layout.mediaRail.posterCardWidth,
  userView: layout.mediaRail.userViewCardWidth,
};

// Keep the desktop episode card at 256 and scale the other rails with it.
const DESKTOP_CARD_SCALE = 256 / HOME_RAIL_CARD_WIDTHS.episode;

export type HomeRailType = keyof typeof HOME_RAIL_CARD_WIDTHS;

export function getHomeRailLayout({
  desktop = false,
  type,
  ...viewport
}: {
  desktop?: boolean;
  gap: number;
  horizontalPadding: number;
  type: HomeRailType;
  viewportWidth: number;
}) {
  const scale = desktop ? DESKTOP_CARD_SCALE : 1;
  const cardWidth = Math.round(HOME_RAIL_CARD_WIDTHS[type] * scale);
  return {
    cardWidth,
    listProps: getMediaRailListConfig({ ...viewport, cardWidth }),
  };
}

export const HOME_CAROUSEL_IMAGE_WIDTHS = {
  atmosphere: 160,
  hero: 1000,
} as const;

// The native resize layer applies the same desktop limits during a live drag.
export function getCarouselHeight(width: number, height: number, desktop: boolean) {
  const preferred = desktop ? Math.max(248, width * 0.5) : Math.max(220, width * 0.45);
  return Math.round(Math.min(desktop ? 480 : 400, preferred, height * (desktop ? 0.55 : 0.48)));
}
