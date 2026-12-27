import { describe, expect, it } from 'vitest';

import {
  getCarouselHeight,
  getHomeRailLayout,
  HOME_CAROUSEL_IMAGE_WIDTHS,
} from './homePerformanceConfig';

describe('home performance configuration', () => {
  it.each([
    ['episode', 220, 256, 3, 6, 5],
    ['series', 120, 140, 4, 9, 8],
    ['userView', 200, 233, 3, 6, 5],
  ] as const)(
    'sizes and batches the %s rail for the available space',
    (type, baseWidth, desktopWidth, phoneCount, tabletCount, desktopCount) => {
      const rail = { gap: 16, horizontalPadding: 20, type };
      const phone = getHomeRailLayout({ ...rail, viewportWidth: 390 });
      const tablet = getHomeRailLayout({ ...rail, viewportWidth: 1024 });
      const desktop = getHomeRailLayout({ ...rail, viewportWidth: 1000, desktop: true });

      expect(phone.cardWidth).toBe(baseWidth);
      expect(tablet.cardWidth).toBe(baseWidth);
      expect(desktop.cardWidth).toBe(desktopWidth);
      expect(phone.listProps.initialNumToRender).toBe(phoneCount);
      expect(tablet.listProps.initialNumToRender).toBe(tabletCount);
      expect(desktop.listProps.initialNumToRender).toBe(desktopCount);
      for (const { listProps } of [phone, tablet, desktop]) {
        expect(listProps.windowSize).toBe(3);
        expect(listProps.maxToRenderPerBatch).toBe(3);
      }
    },
  );

  it('falls back to one item before a valid viewport is available', () => {
    expect(
      getHomeRailLayout({
        gap: Number.NaN,
        horizontalPadding: Number.NaN,
        type: 'episode',
        viewportWidth: 0,
      }).listProps,
    ).toEqual({
      initialNumToRender: 1,
      maxToRenderPerBatch: 1,
      windowSize: 3,
    });
  });

  it('tracks 75% of the visible desktop height through resizing and fullscreen', () => {
    expect(getCarouselHeight(1400, 600, true)).toBe(450);
    expect(getCarouselHeight(1400, 1000, true)).toBe(750);
    expect(getCarouselHeight(2380, 1497, true)).toBe(1123);
  });

  it('keeps desktop height stable when only the sidebar or pane width changes', () => {
    expect(getCarouselHeight(800, 1000, true)).toBe(750);
    expect(getCarouselHeight(420, 1000, true)).toBe(750);
  });

  it('keeps the existing tablet height limits', () => {
    expect(getCarouselHeight(420, 700, false)).toBe(220);
    expect(getCarouselHeight(800, 1000, false)).toBe(360);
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
