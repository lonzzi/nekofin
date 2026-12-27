import { ContentDimensionsProvider } from '@/hooks/useContentDimensions';
import { OpenPlayerWindowContext, type PlayerWindowRequest } from '@/hooks/useOpenPlayer';
import { MediaServerContext, useMediaServers } from '@/lib/contexts/MediaServerContext';
import { ThemePreferenceContext, useThemePreference } from '@/lib/contexts/ThemePreferenceContext';
import { i18n, t } from '@/lib/i18n';
import {
  PerformanceMonitorActionsContext,
  PerformanceMonitorSettingsContext,
  usePerformanceMonitorActions,
  usePerformanceMonitorSettings,
} from '@/lib/performance/PerformanceMonitorContext';
import { createMediaApiFromServerInfo } from '@/services/media';
import { NativeModule, requireNativeModule } from 'expo-modules-core';
import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Alert, AppRegistry } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Controls } from './Controls';
import { PlayerSession } from './PlayerSession';
import { PlayerWindowPortal, PlayerWindowSurface } from './PlayerWindowSurface';

declare class PlayerWindowModule extends NativeModule<{ onPlayerWindowClosed: () => void }> {
  openPlayerWindow(): Promise<void>;
  closePlayerWindow(): Promise<void>;
}
const native = requireNativeModule<PlayerWindowModule>('NativeLayout');

function PlayerWindow() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'black' }}>
      <SafeAreaProvider>
        <ContentDimensionsProvider>
          <PlayerWindowSurface />
        </ContentDimensionsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
AppRegistry.registerComponent('NekoFinPlayer', () => PlayerWindow);

export function PlayerWindowProvider({ children }: PropsWithChildren) {
  const [request, setRequest] = useState<PlayerWindowRequest | null>(null);
  const opening = useRef<Promise<void> | null>(null);
  const open = useCallback(async (next: PlayerWindowRequest) => {
    const activation = (opening.current ??= native.openPlayerWindow());
    try {
      await activation;
      setRequest(next);
    } catch (error) {
      console.warn('Could not open the player window', error);
      Alert.alert(t('player.playbackFailed'));
    } finally {
      if (opening.current === activation) opening.current = null;
    }
  }, []);

  useEffect(() => {
    const closed = native.addListener('onPlayerWindowClosed', () => setRequest(null));
    return () => closed.remove();
  }, []);

  const lifecycle = useMemo(
    () => ({
      entryVisible: true,
      isExiting: false,
      exitPreparation: null,
      window: {
        close: () => void native.closePlayerWindow(),
        selectEpisode: (itemId: string) =>
          setRequest((current) => current && { server: current.server, params: { itemId } }),
      },
    }),
    [],
  );

  return (
    <OpenPlayerWindowContext value={open}>
      {children}
      {request && (
        <WindowContent request={request}>
          <PlayerSession
            key={JSON.stringify([request.server.id, request.params])}
            params={request.params}
            lifecycle={lifecycle}
          >
            <Controls />
          </PlayerSession>
        </WindowContent>
      )}
    </OpenPlayerWindowContext>
  );
}

function WindowContent({
  request: { server },
  children,
}: PropsWithChildren<{ request: PlayerWindowRequest }>) {
  const theme = useThemePreference();
  const actions = usePerformanceMonitorActions();
  const diagnostics = usePerformanceMonitorSettings();
  const library = useMediaServers();
  // Browsing another server must not redirect the active stream or stop report.
  const currentApi = useMemo(() => createMediaApiFromServerInfo(server), [server]);
  const media = useMemo(
    () => ({ ...library, currentServer: server, currentApi }),
    [currentApi, library, server],
  );

  return (
    <PlayerWindowPortal>
      <I18nextProvider i18n={i18n}>
        <ThemePreferenceContext value={theme}>
          <MediaServerContext value={media}>
            <PerformanceMonitorActionsContext value={actions}>
              <PerformanceMonitorSettingsContext value={diagnostics}>
                {children}
              </PerformanceMonitorSettingsContext>
            </PerformanceMonitorActionsContext>
          </MediaServerContext>
        </ThemePreferenceContext>
      </I18nextProvider>
    </PlayerWindowPortal>
  );
}
