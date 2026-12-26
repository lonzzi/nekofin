import { describe, expect, it } from 'vitest';

import {
  cacheSizeLabel,
  canCachePlayback,
  estimatePrefetchedProgress,
  playbackCacheSettings,
} from './playbackCache';

const url = 'https://server.test/jellyfin/Videos/id/stream?static=true&mediaSourceId=version';

describe('multi-connection playback cache', () => {
  it('is opt-in and bounds values loaded from storage', () => {
    expect(playbackCacheSettings()).toEqual({ enabled: false, connections: 4, sizeMB: 128 });
    expect(playbackCacheSettings(true, 99, -1)).toEqual({
      enabled: true,
      connections: 4,
      sizeMB: 128,
    });
    expect(playbackCacheSettings(true, 8, 512)).toEqual({
      enabled: true,
      connections: 8,
      sizeMB: 512,
    });
  });

  it('only accepts static video files with known on-demand media', () => {
    expect(canCachePlayback(url, {}, 'Movie')).toBe(true);
    expect(canCachePlayback(url.replace('/jellyfin/', '/emby/'), {}, 'Episode')).toBe(true);
    expect(canCachePlayback(url, { IsInfiniteStream: true }, 'Movie')).toBe(false);
    expect(canCachePlayback(url, { LiveStreamId: 'live' }, 'Episode')).toBe(false);
    expect(canCachePlayback(url, { TranscodingUrl: '/master.m3u8' }, 'Movie')).toBe(false);
    expect(canCachePlayback(url, {}, 'Program')).toBe(false);
    expect(canCachePlayback(url, undefined, 'Movie')).toBe(false);
  });

  it('accepts intermediate request limits and small and large disk budgets', () => {
    for (let n = 2; n <= 16; n++)
      expect(playbackCacheSettings(true, n, 16)).toEqual({
        enabled: true,
        connections: n,
        sizeMB: 16,
      });
    expect(playbackCacheSettings(true, 16, 2048)).toEqual({
      enabled: true,
      connections: 16,
      sizeMB: 2048,
    });
    expect(playbackCacheSettings(true, 3.5, 2049)).toEqual({
      enabled: true,
      connections: 4,
      sizeMB: 128,
    });
    expect(cacheSizeLabel(96)).toBe('96 MB');
    expect(cacheSizeLabel(1536)).toBe('1.5 GB');
  });

  it('estimates only consecutive bytes beyond the native MPV buffer, even across a seek', () => {
    const stats = {
      totalBytes: 1000,
      readOffset: 400,
      aheadBytes: 120,
      cachedBytes: 650,
      activeRequests: 3,
    };
    expect(estimatePrefetchedProgress(0.5, stats)).toBeCloseTo(0.6);
    expect(estimatePrefetchedProgress(0.75, { ...stats, readOffset: 880 })).toBe(1);
    expect(estimatePrefetchedProgress(0.1, { ...stats, readOffset: 100 })).toBeCloseTo(0.22);
    expect(estimatePrefetchedProgress(0.5, null)).toBe(0);
    expect(estimatePrefetchedProgress(0.5, { ...stats, aheadBytes: 0 })).toBe(0);
    expect(estimatePrefetchedProgress(0.5, { ...stats, readOffset: 995 })).toBe(0);
    expect(estimatePrefetchedProgress(NaN, stats)).toBe(0);
    expect(estimatePrefetchedProgress(0, stats)).toBe(0);
    expect(estimatePrefetchedProgress(1, stats)).toBe(0);
  });

  it.each([
    null,
    'no url',
    'file:///Videos/id/stream?static=true',
    url.replace('true', 'false'),
    url.replace('stream?', 'master.m3u8?'),
    url.replace('stream?', 'stream.ts?'),
  ])('skips incompatible routes (%s)', (address) => {
    expect(canCachePlayback(address, {}, 'Movie')).toBe(false);
  });
});
