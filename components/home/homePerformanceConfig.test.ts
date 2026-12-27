import { describe, expect, it } from 'vitest';

import {
  getCarouselHeight,
  getHomeRailCardWidth,
  getHomeRailListConfig,
  HOME_CAROUSEL_IMAGE_WIDTHS,
} from './homePerformanceConfig';

describe('home performance configuration', () => {
  it('renders the visible phone items plus one while keeping a small window', () => {
    const baseInput = {
      gap: 16,
      horizontalPadding: 20,
      viewportWidth: 390,
    };

    expect(getHomeRailListConfig({ ...baseInput, type: 'episode' })).toEqual({
      initialNumToRender: 3,
      maxToRenderPerBatch: 3,
      windowSize: 3,
    });
    expect(getHomeRailListConfig({ ...baseInput, type: 'series' })).toEqual({
      initialNumToRender: 4,
      maxToRenderPerBatch: 3,
      windowSize: 3,
    });
    expect(getHomeRailListConfig({ ...baseInput, type: 'userView' })).toEqual({
      initialNumToRender: 3,
      maxToRenderPerBatch: 3,
      windowSize: 3,
    });
  });

  it('scales the initial rail batch to fill an iPad viewport', () => {
    const baseInput = {
      gap: 16,
      horizontalPadding: 20,
      viewportWidth: 1024,
    };

    expect(getHomeRailListConfig({ ...baseInput, type: 'episode' }).initialNumToRender).toBe(6);
    expect(getHomeRailListConfig({ ...baseInput, type: 'series' }).initialNumToRender).toBe(9);
    expect(getHomeRailListConfig({ ...baseInput, type: 'userView' }).initialNumToRender).toBe(6);
    for (const type of ['episode', 'series', 'userView'] as const) {
      expect(getHomeRailListConfig({ ...baseInput, type }).maxToRenderPerBatch).toBeLessThanOrEqual(
        3,
      );
    }
  });

  it('sizes desktop episode batches to the larger thumbnails without changing other cards', () => {
    expect(getHomeRailCardWidth('episode', true)).toBe(256);
    expect(getHomeRailCardWidth('episode', false)).toBe(220);
    expect(getHomeRailCardWidth('series', true)).toBe(getHomeRailCardWidth('series', false));
    const viewport = { gap: 16, horizontalPadding: 20, viewportWidth: 1024 };
    expect(
      getHomeRailListConfig({ ...viewport, type: 'episode', desktop: true }).initialNumToRender,
    ).toBe(5);
  });

  it('falls back to one item before a valid viewport is available', () => {
    expect(
      getHomeRailListConfig({
        gap: Number.NaN,
        horizontalPadding: Number.NaN,
        type: 'episode',
        viewportWidth: 0,
      }),
    ).toEqual({
      initialNumToRender: 1,
      maxToRenderPerBatch: 1,
      windowSize: 3,
    });
  });

  it('uses the taller desktop carousel within the pane and window bounds', () => {
    expect(getCarouselHeight(1400, 1000, true)).toBe(480);
    expect(getCarouselHeight(800, 1000, true)).toBe(400);
    expect(getCarouselHeight(1400, 600, true)).toBe(330);
    expect(getCarouselHeight(420, 700, true)).toBe(248);
    expect(getCarouselHeight(1400, 1000, false)).toBe(400);
    expect(getCarouselHeight(800, 600, false)).toBe(288);
  });

  it('uses a small atmosphere texture while preserving hero image detail', () => {
    expect(HOME_CAROUSEL_IMAGE_WIDTHS).toEqual({
      atmosphere: 160,
      hero: 1000,
    });
  });
});
