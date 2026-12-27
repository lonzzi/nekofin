import { prepareAuthenticatedServer, upsertMediaServer } from '../../lib/mediaServerStore';
import {
  getActiveServerAccounts,
  isSameMediaServer,
  selectServerAccountIds,
} from '../../lib/serverAccounts';
import type { MediaServerInfo } from '../../services/media/types';

export type Accounts = {
  servers: MediaServerInfo[];
  selectedIds: string[];
  currentId: string | null;
  homeServerId: string | null;
};

export const emptyAccounts: Accounts = {
  servers: [],
  selectedIds: [],
  currentId: null,
  homeServerId: null,
};

type Action =
  | { type: 'restore'; accounts: Accounts }
  | { type: 'login'; info: Omit<MediaServerInfo, 'id' | 'createdAt'>; now: number }
  | { type: 'select' | 'current' | 'remove'; id: string }
  | { type: 'home'; id: string | null }
  | { type: 'profile'; server: MediaServerInfo; username: string; userAvatar: string };

// Keep one selected user per server. Opening an item from the aggregate home
// changes the playback session without changing the user's chosen home view.
export function accountsReducer(state: Accounts, action: Action): Accounts {
  if (action.type === 'restore') return action.accounts;
  if (action.type === 'login') {
    const account = prepareAuthenticatedServer(state.servers, action.info);
    const servers = upsertMediaServer(state.servers, account, action.now);
    return accountsReducer({ ...state, servers }, { type: 'home', id: account.id });
  }
  if (action.type === 'profile') {
    const { server, username, userAvatar } = action;
    if (
      !state.servers.includes(server) ||
      (server.username === username && server.userAvatar === userAvatar)
    )
      return state;
    return {
      ...state,
      servers: state.servers.map((s) => (s === server ? { ...s, username, userAvatar } : s)),
    };
  }
  if (action.type === 'home' && action.id === null) return { ...state, homeServerId: null };
  const server = state.servers.find((s) => s.id === action.id);
  if (!server) return state;
  if (action.type === 'current') return { ...state, currentId: server.id };
  if (action.type === 'remove') {
    const servers = state.servers.filter((s) => s.id !== server.id);
    const selectedIds = state.selectedIds.filter((id) => id !== server.id);
    const active = getActiveServerAccounts(servers, selectedIds);
    const next = active.find((s) => isSameMediaServer(s, server)) ?? active[0];
    return {
      servers,
      selectedIds,
      currentId: state.currentId === server.id ? (next?.id ?? null) : state.currentId,
      homeServerId: state.homeServerId === server.id ? (next?.id ?? null) : state.homeServerId,
    };
  }
  const home = state.servers.find((s) => s.id === state.homeServerId);
  return {
    ...state,
    currentId: server.id,
    selectedIds: selectServerAccountIds(state.servers, state.selectedIds, server),
    homeServerId:
      action.type === 'home' || (home && isSameMediaServer(home, server))
        ? server.id
        : state.homeServerId,
  };
}
