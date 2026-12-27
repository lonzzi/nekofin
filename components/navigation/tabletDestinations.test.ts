import { describe, expect, it } from 'vitest';

import { isLibraryHome, tabletDestinationKey, tabletDestinations } from './tabletDestinations';

describe('tablet sidebar route selection', () => {
  it('preserves sidebar ordering while sharing app route definitions', () => {
    expect(tabletDestinations.map((entry) => entry.key)).toEqual([
      'home',
      'servers',
      'favorites',
      'search',
      'settings',
    ]);
  });
  it.each([
    [['(tabs)', '(home)', 'movie', 'film'], 'home'],
    [['(tabs)', '(servers)', 'library'], 'servers'],
    [['(tabs)', '(servers)', 'add-server', 'emby'], 'servers'],
    [['(tabs)', '(favorites)', 'episode'], 'favorites'],
    [['(tabs)', '(search)', 'series', 'show'], 'search'],
    [['(tabs)', '(settings)', 'audio'], 'settings'],
    [['(tabs)', '(settings)', 'subtitle-fonts'], 'settings'],
    [['(tabs)', '(settings)', 'subtitle-font-url'], 'settings'],
    [['(tabs)', '(settings)', 'playback'], 'settings'],
    [['(tabs)', '(settings)', 'danmaku-source', 'source-id'], 'settings'],
    [['(tabs)', '(settings)', 'danmaku-sources'], 'settings'],
    [['(tabs)', '(settings)', 'performance'], 'settings'],
    [['(tabs)', '(settings)'], 'settings'],
  ])('keeps the active destination for %j', (segments, expected) => {
    expect(tabletDestinationKey(segments)).toBe(expected);
  });
});

describe('Mac library window toolbar', () => {
  it.each([
    [['(tabs)', '(home)'], true],
    [['(tabs)', '(home)', 'index'], true],
    [['(tabs)', '(search)', '(root)'], false],
    [['(tabs)', '(settings)', 'playback'], false],
    [['(tabs)', '(home)', 'movie', 'id'], false],
    [['player'], false],
  ] as const)('selects the window toolbar for %j', (segments, visible) => {
    expect(isLibraryHome(segments)).toBe(visible);
  });
});
