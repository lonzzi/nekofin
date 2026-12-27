import type { PlayerParams } from '@/components/player/PlayerSession';
import { useTracedRouter } from '@/hooks/performance/useTracedRouter';
import { useMediaServers } from '@/lib/contexts/MediaServerContext';
import type { MediaServerInfo } from '@/services/media/types';
import { createContext, useCallback, useContext } from 'react';

export type PlayerWindowRequest = { params: PlayerParams; server: MediaServerInfo };
export const OpenPlayerWindowContext = createContext<
  ((request: PlayerWindowRequest) => void) | null
>(null);

/** All play buttons share the same presentation and server selection rules. */
export function useOpenPlayer(scope: string) {
  const router = useTracedRouter(scope);
  const { currentServer, setCurrentServer } = useMediaServers();
  const openWindow = useContext(OpenPlayerWindowContext);

  return useCallback(
    (params: PlayerParams, server = currentServer) => {
      if (openWindow) {
        if (server) openWindow({ params, server });
        return;
      }
      if (server && server.id !== currentServer?.id) setCurrentServer(server);
      router.push({ pathname: '/player', params });
    },
    [currentServer, openWindow, router, setCurrentServer],
  );
}
