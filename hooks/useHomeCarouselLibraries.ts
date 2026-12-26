import { storage } from '@/lib/storage';
import {
  getHomeCarouselLibraries,
  subscribeToHomeCarouselLibraries,
  type HomeCarouselLibraries,
} from '@/lib/utils/homeCarouselConfig';
import { useMemo, useSyncExternalStore } from 'react';
import { useMMKVBoolean } from 'react-native-mmkv';

export function useHomeCarouselEnabled() {
  const [enabled = true, setEnabled] = useMMKVBoolean('home.carouselEnabled', storage);
  return { enabled, setEnabled };
}

/** Keep mounted account and aggregate homes in sync with saved library choices. */
export function useHomeCarouselLibraries(serverIds: string[]) {
  const getSnapshot = () =>
    JSON.stringify(Object.fromEntries(serverIds.map((id) => [id, getHomeCarouselLibraries(id)])));
  const snapshot = useSyncExternalStore(subscribeToHomeCarouselLibraries, getSnapshot, getSnapshot);
  return useMemo(() => JSON.parse(snapshot) as Record<string, HomeCarouselLibraries>, [snapshot]);
}
