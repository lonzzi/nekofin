import { getActiveServerAccounts } from '../../lib/serverAccounts';
import { getServerConnections } from '../../lib/serverConnections';
import type { MediaServerInfo } from '../../services/media/types';
import type { Accounts } from './accounts';

// Only persist the fields consumed by MediaServerInfo and the account menu.
// In particular, do not serialize passwords or the developer login parameters.
export function encodeAccounts(accounts: Accounts, deviceId: string): string {
  if (!accounts.servers.length) return '';
  return JSON.stringify({ version: 1, deviceId, ...accounts }, [
    'version',
    'deviceId',
    'currentId',
    'homeServerId',
    'selectedIds',
    'servers',
    'id',
    'type',
    'address',
    'name',
    'note',
    'userId',
    'username',
    'userAvatar',
    'accessToken',
    'createdAt',
    'remoteServerId',
    'connections',
    'nameKind',
    'connectionPolicy',
    'enabled',
    'defaultConnectionId',
    'localConnectionId',
  ]);
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function readServer(server: MediaServerInfo): MediaServerInfo {
  if (
    !server ||
    ![server.id, server.address, server.userId, server.accessToken].every(nonEmpty) ||
    !['jellyfin', 'emby'].includes(server.type) ||
    typeof server.username !== 'string' ||
    typeof server.name !== 'string' ||
    !Number.isFinite(server.createdAt)
  )
    throw new Error('Invalid saved account');
  return { ...server, connections: getServerConnections(server) };
}

export function decodeAccounts(snapshot: string): { accounts: Accounts; deviceId: string } {
  const saved = JSON.parse(snapshot);
  if (
    saved?.version !== 1 ||
    !nonEmpty(saved.deviceId) ||
    !Array.isArray(saved.servers) ||
    !saved.servers.length ||
    !Array.isArray(saved.selectedIds)
  )
    throw new Error('Invalid saved account list');
  const servers: MediaServerInfo[] = saved.servers.map(readServer);
  const ids = new Set(servers.map((s) => s.id));
  if (ids.size !== servers.length) throw new Error('Duplicate saved account');

  // Ignore obsolete selection IDs without losing the other signed-in users.
  const preferred = [...saved.selectedIds, saved.homeServerId, saved.currentId].filter((id) =>
    ids.has(id),
  );
  const active = getActiveServerAccounts(servers, preferred);
  const selectedIds = active.map((server) => server.id);
  const homeServerId = selectedIds.includes(saved.homeServerId) ? saved.homeServerId : null;
  const currentId = ids.has(saved.currentId) ? saved.currentId : (homeServerId ?? selectedIds[0]);
  return { accounts: { servers, currentId, homeServerId, selectedIds }, deviceId: saved.deviceId };
}
