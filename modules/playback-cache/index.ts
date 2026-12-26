import type { PlaybackCacheStats } from '@/lib/playbackCache';
import { randomUUID } from 'expo-crypto';
import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

declare class PlaybackCacheModule extends NativeModule<{
  onCacheFailure: (event: { id: string }) => void;
}> {
  open(id: string, url: string, connections: number, sizeMB: number): Promise<string | null>;
  close(id: string): Promise<void>;
  stats?(id: string): Promise<PlaybackCacheStats | null>;
}

const cache = requireOptionalNativeModule<PlaybackCacheModule>('PlaybackCache');
export const hasPlaybackCache = !!cache;

export type PlaybackAddress = {
  url: string | null;
  fallback?: () => void;
  readStats?: () => Promise<PlaybackCacheStats | null>;
};

export function openPlaybackCache(
  { url, connections, sizeMB }: { url: string; connections: number; sizeMB: number },
  ready: (address: PlaybackAddress) => void,
  retryDirect: () => void,
) {
  if (!cache) return;
  const id = randomUUID();
  let active = true;
  const dispose = () => {
    if (!active) return;
    active = false;
    listener.remove();
    void cache.close(id).catch(() => {});
  };
  const fallback = () => {
    // mpv and the native cache may both report the same interruption.
    if (!active) return;
    dispose();
    retryDirect();
  };
  const listener = cache.addListener('onCacheFailure', (event) => {
    if (event.id === id) fallback();
  });
  void cache
    .open(id, url, connections, sizeMB)
    .catch(() => null)
    .then((address) => {
      if (!active) return;
      if (address) {
        ready({
          url: address,
          fallback,
          readStats: async () => {
            if (!active) return null;
            const stats = await cache.stats?.(id);
            return active && stats ? stats : null;
          },
        });
      } else {
        dispose();
        ready({ url });
      }
    });
  return dispose;
}
