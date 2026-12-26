import { playbackCacheSettings } from '@/lib/playbackCache';
import { storage } from '@/lib/storage';
import { useMMKVBoolean, useMMKVNumber } from 'react-native-mmkv';

export function usePlaybackCacheSettings() {
  const [enabled, setEnabled] = useMMKVBoolean('playback.cache.enabled', storage);
  const [connections, setConnections] = useMMKVNumber('playback.cache.connections', storage);
  const [sizeMB, setSizeMB] = useMMKVNumber('playback.cache.sizeMB', storage);
  return {
    ...playbackCacheSettings(enabled, connections, sizeMB),
    setEnabled,
    setConnections,
    setSizeMB,
  };
}
