import { DanmakuSettingsContext, useDanmakuSettings } from '@/lib/contexts/DanmakuSettingsContext';
import { DanmakuSourcesContext, useDanmakuSources } from '@/lib/contexts/DanmakuSourcesContext';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  useLayoutEffect,
  useSyncExternalStore,
  type PropsWithChildren,
  type ReactElement,
} from 'react';

// Both desktop hosts run two React roots in one JS runtime. Keep credentials
// and live settings in that runtime instead of serializing them to a window.
const listeners = new Set<() => void>();
let content: ReactElement | null = null;
function renderWindow(next: ReactElement | null) {
  content = next;
  listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
export function PlayerWindowSurface() {
  return useSyncExternalStore(subscribe, () => content);
}

export function PlayerWindowPortal({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const sources = useDanmakuSources();
  const settings = useDanmakuSettings();
  useLayoutEffect(() => {
    renderWindow(
      <QueryClientProvider client={queryClient}>
        <DanmakuSourcesContext value={sources}>
          <DanmakuSettingsContext value={settings}>{children}</DanmakuSettingsContext>
        </DanmakuSourcesContext>
      </QueryClientProvider>,
    );
  }, [children, queryClient, settings, sources]);
  useLayoutEffect(() => () => renderWindow(null), []);
  return null;
}
