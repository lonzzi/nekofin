import type { StreamInfo } from '@/services/media/jellyfin/stream';

export const MIN_CACHE_CONNECTIONS = 2;
export const MAX_CACHE_CONNECTIONS = 16;
export const CACHE_SIZES_MB = [
  16, 32, 64, 96, 128, 192, 256, 384, 512, 768, 1024, 1536, 2048,
] as const;

export type PlaybackCacheStats = {
  totalBytes: number;
  readOffset: number;
  aheadBytes: number;
  cachedBytes: number;
  activeRequests: number;
};

export type PlaybackCacheInfo = {
  status: 'disabled' | 'checking' | 'unsupported' | 'active' | 'fallback';
  connections: number;
  sizeMB: number;
  readStats?: () => Promise<PlaybackCacheStats | null>;
};

export function cacheSizeLabel(sizeMB: number) {
  return sizeMB >= 1024 ? `${sizeMB / 1024} GB` : `${sizeMB} MB`;
}

export function playbackCacheSettings(enabled?: boolean, connections?: number, sizeMB?: number) {
  return {
    enabled: enabled === true,
    connections:
      connections != null &&
      Number.isInteger(connections) &&
      connections >= MIN_CACHE_CONNECTIONS &&
      connections <= MAX_CACHE_CONNECTIONS
        ? connections
        : 4,
    sizeMB: CACHE_SIZES_MB.find((value) => value === sizeMB) ?? 128,
  };
}

/** Anchor at mpv's buffered timestamp, then estimate the unconsumed part of the file.
 * Bytes behind the reader and disjoint blocks are deliberately excluded. */
export function estimatePrefetchedProgress(buffered: number, stats: PlaybackCacheStats | null) {
  if (!stats || !Number.isFinite(buffered) || buffered <= 0 || buffered >= 1) return 0;
  const { totalBytes, readOffset, aheadBytes } = stats;
  const remaining = totalBytes - readOffset;
  if (
    !Number.isFinite(remaining) ||
    readOffset < 0 ||
    !Number.isFinite(aheadBytes) ||
    aheadBytes <= 0 ||
    aheadBytes > remaining
  )
    return 0;
  return buffered + (1 - buffered) * (aheadBytes / remaining);
}

/** Only the original static file has a stable byte offset across requests. */
export function canCachePlayback(
  url: string | null,
  source: StreamInfo['mediaSource'],
  itemType?: string,
) {
  if (
    !url ||
    !source ||
    source.IsInfiniteStream ||
    source.LiveStreamId ||
    source.TranscodingUrl ||
    !itemType ||
    !['Movie', 'Episode', 'Video', 'MusicVideo', 'Trailer'].includes(itemType)
  )
    return false;
  try {
    const parsed = new URL(url);
    return (
      ['http:', 'https:'].includes(parsed.protocol) &&
      /\/Videos\/[^/]+\/stream$/i.test(parsed.pathname) &&
      parsed.searchParams.get('static') === 'true'
    );
  } catch {
    return false;
  }
}
