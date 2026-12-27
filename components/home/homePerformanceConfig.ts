import { getMediaRailListConfig } from '@/components/media/railPerformanceConfig';

const HOME_RAIL_CARD_WIDTHS = {
  episode: 220,
  series: 120,
  userView: 200,
} as const;

export type HomeRailType = keyof typeof HOME_RAIL_CARD_WIDTHS;

export function getHomeRailCardWidth(type: HomeRailType, desktop: boolean) {
  return desktop && type === 'episode' ? 256 : HOME_RAIL_CARD_WIDTHS[type];
}

export function getHomeRailListConfig({
  desktop = false,
  gap,
  horizontalPadding,
  type,
  viewportWidth,
}: {
  desktop?: boolean;
  gap: number;
  horizontalPadding: number;
  type: HomeRailType;
  viewportWidth: number;
}) {
  return getMediaRailListConfig({
    gap,
    horizontalPadding,
    cardWidth: getHomeRailCardWidth(type, desktop),
    viewportWidth,
  });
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
