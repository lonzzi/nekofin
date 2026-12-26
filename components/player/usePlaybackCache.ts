import { usePlaybackCacheSettings } from '@/hooks/usePlaybackCacheSettings';
import {
  canCachePlayback,
  estimatePrefetchedProgress,
  type PlaybackCacheInfo,
  type PlaybackCacheStats,
} from '@/lib/playbackCache';
import {
  hasPlaybackCache,
  openPlaybackCache,
  type PlaybackAddress,
} from '@/modules/playback-cache';
import type { StreamInfo } from '@/services/media/jellyfin/stream';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

export function usePlaybackCache({
  context,
  source,
  itemType,
  selectionKey,
  monitor,
  retry,
}: {
  context: { sourceUrl: string | null };
  source: StreamInfo['mediaSource'];
  itemType?: string;
  selectionKey: string;
  monitor: boolean;
  retry: () => void;
}): PlaybackAddress & { cacheInfo?: PlaybackCacheInfo } {
  const { enabled, connections, sizeMB } = usePlaybackCacheSettings();
  const url = context.sourceUrl;
  const [bypass, setBypass] = useState<string | null>(null);
  const eligible =
    hasPlaybackCache &&
    enabled &&
    bypass !== selectionKey &&
    canCachePlayback(url, source, itemType);
  const request = useMemo(
    () => (eligible && url ? { context, selectionKey, url, connections, sizeMB } : null),
    [eligible, context, selectionKey, url, connections, sizeMB],
  );
  const [ready, setReady] = useState<{
    request: NonNullable<typeof request>;
    address: PlaybackAddress;
  } | null>(null);

  const retryRef = useRef(retry);
  useLayoutEffect(() => {
    retryRef.current = retry;
  }, [retry]);

  useLayoutEffect(() => {
    if (!request) return;
    return openPlaybackCache(
      request,
      (address) => setReady({ request, address }),
      () => {
        // Reuse the player's position/track recovery, bypassing the cache for this selection.
        setBypass(request.selectionKey);
        retryRef.current();
      },
    );
  }, [request]);

  // Keep the negotiated URL for track/session identity. Only mpv consumes this address.
  if (!hasPlaybackCache) return { url };
  const address: PlaybackAddress = !request
    ? { url }
    : ready?.request === request
      ? ready.address
      : { url: null };
  let status: PlaybackCacheInfo['status'];
  if (!enabled) status = 'disabled';
  else if (bypass === selectionKey) status = 'fallback';
  else if (!address.url) status = 'checking';
  else if (!request) status = 'unsupported';
  else status = address.fallback ? 'active' : 'fallback';
  return {
    ...address,
    cacheInfo: { status, connections, sizeMB, readStats: monitor ? address.readStats : undefined },
  };
}

// Sample only while controls are visible. Keep disk I/O and React renders off the progress path.
export function usePlaybackCacheProgress(
  readStats: PlaybackCacheInfo['readStats'],
  buffered: SharedValue<number> | undefined,
) {
  const progress = useSharedValue(0);
  const sample = useRef<PlaybackCacheStats | null>(null);
  useLayoutEffect(() => {
    sample.current = null;
    progress.set(0);
    if (!readStats || !buffered) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const stats = await readStats().catch(() => null);
      if (cancelled) return;
      sample.current = stats;
      progress.set(estimatePrefetchedProgress(buffered.get(), stats));
      timer = setTimeout(refresh, 400);
    };
    void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [buffered, progress, readStats]);
  return { progress, sample };
}
