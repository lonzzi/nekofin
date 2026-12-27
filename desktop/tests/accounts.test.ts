import { describe, expect, it } from 'vitest';

import { getActiveServerAccounts } from '../../lib/serverAccounts';
import { accountsReducer, emptyAccounts } from '../src/accounts';
import { decodeAccounts, encodeAccounts } from '../src/accountSnapshot';

function login(state: typeof emptyAccounts, userId: string, host = 'one', accessToken = 'first') {
  return accountsReducer(state, {
    type: 'login',
    info: {
      type: 'jellyfin',
      address: 'https://' + host + '.test',
      name: host,
      remoteServerId: host,
      userId,
      username: userId,
      userAvatar: '',
      accessToken,
    },
    now: state.servers.length + 1,
  });
}

describe('Windows account menu and sidebar', () => {
  it('keeps both accounts but shows one active user per server', () => {
    const state = login(login(login(emptyAccounts, 'a'), 'b'), 'c', 'two');
    const [a, b, c] = state.servers;
    expect(getActiveServerAccounts(state.servers, state.selectedIds)).toEqual([b, c]);
    const home = accountsReducer(state, { type: 'home', id: b.id });
    const switched = accountsReducer(home, { type: 'select', id: a.id });
    expect(getActiveServerAccounts(switched.servers, switched.selectedIds)).toEqual([a, c]);
    expect(switched.currentId).toBe(a.id);
    expect(switched.homeServerId).toBe(a.id);
  });

  it('keeps aggregate home when opening media or switching the current account', () => {
    const state = login(login(login(emptyAccounts, 'a'), 'b'), 'c', 'two');
    const [a, b] = state.servers;
    const all = accountsReducer(state, { type: 'home', id: null });
    const playback = accountsReducer(all, { type: 'current', id: b.id });
    expect(playback.currentId).toBe(b.id);
    expect(playback.homeServerId).toBeNull();
    expect(playback.selectedIds).toEqual(state.selectedIds);
    const switched = accountsReducer(playback, { type: 'select', id: a.id });
    expect(switched.currentId).toBe(a.id);
    expect(switched.homeServerId).toBeNull();
  });

  it('replaces a renewed session and ignores its previous profile request', () => {
    const initial = login(emptyAccounts, 'a');
    const previous = initial.servers[0];
    const renewed = login(initial, 'a', 'one', 'renewed');
    expect(renewed.servers).toEqual([{ ...previous, accessToken: 'renewed' }]);
    const profile = { type: 'profile', username: 'renamed', userAvatar: 'avatar' } as const;
    expect(accountsReducer(renewed, { ...profile, server: previous })).toBe(renewed);
    const updated = accountsReducer(renewed, { ...profile, server: renewed.servers[0] });
    expect(updated.servers[0]).toMatchObject({ username: 'renamed', userAvatar: 'avatar' });
  });

  it('prefers another account of the same server on removal, then the next server', () => {
    const state = login(login(login(emptyAccounts, 'c', 'two'), 'a'), 'b');
    const [c, a, b] = state.servers;
    const remaining = accountsReducer(state, { type: 'remove', id: b.id });
    expect(remaining.currentId).toBe(a.id);
    expect(remaining.homeServerId).toBe(a.id);
    const other = accountsReducer(remaining, { type: 'remove', id: a.id });
    expect(other.currentId).toBe(c.id);
    expect(other.homeServerId).toBe(c.id);
    expect(accountsReducer(other, { type: 'remove', id: c.id })).toEqual(emptyAccounts);
  });
});

describe('Windows account persistence', () => {
  const deviceId = 'desktop';
  const initial = login(login(login(emptyAccounts, 'a'), 'b', 'one', 'second'), 'c', 'two');
  const [a, b, c] = initial.servers;
  function restart(accounts: typeof emptyAccounts) {
    const decoded = decodeAccounts(encodeAccounts(accounts, deviceId));
    expect(decoded.deviceId).toBe(deviceId);
    return accountsReducer(emptyAccounts, { type: 'restore', accounts: decoded.accounts });
  }

  it('restores the last account and keeps the other users and their own sessions', () => {
    const selected = accountsReducer(initial, { type: 'home', id: b.id });
    const restored = restart(selected);
    expect(restored.servers).toEqual([a, b, c]);
    expect(restored.currentId).toBe(b.id);
    expect(restored.homeServerId).toBe(b.id);
    expect(getActiveServerAccounts(restored.servers, restored.selectedIds)).toEqual([b, c]);
    const switched = restart(accountsReducer(restored, { type: 'select', id: a.id }));
    expect(switched.currentId).toBe(a.id);
    expect(switched.homeServerId).toBe(a.id);
    expect(switched.servers).toEqual([a, b, c]);
  });

  it('restores aggregate home independently of the last playback server', () => {
    const all = accountsReducer(initial, { type: 'home', id: null });
    const restored = restart(accountsReducer(all, { type: 'current', id: b.id }));
    expect(restored.homeServerId).toBeNull();
    expect(restored.currentId).toBe(b.id);
    expect(getActiveServerAccounts(restored.servers, restored.selectedIds)).toEqual([b, c]);
  });

  it('does not restore removed users or retain data after the last removal', () => {
    const state = restart(accountsReducer(initial, { type: 'remove', id: b.id }));
    expect(state.servers).toEqual([a, c]);
    const last = restart(accountsReducer(state, { type: 'remove', id: a.id }));
    expect(encodeAccounts(accountsReducer(last, { type: 'remove', id: c.id }), deviceId)).toBe('');
  });

  it('drops obsolete selections and never serializes an input password', () => {
    const servers = initial.servers.map((server) => ({ ...server, password: 'not-for-storage' }));
    const encoded = encodeAccounts(
      {
        servers,
        homeServerId: 'removed',
        currentId: 'removed',
        selectedIds: ['removed', b.id],
      },
      deviceId,
    );
    expect(encoded).not.toContain('not-for-storage');
    const { accounts } = decodeAccounts(encoded);
    expect(accounts.currentId).toBe(b.id);
    expect(accounts.homeServerId).toBeNull();
    expect(accounts.selectedIds).toEqual([b.id, c.id]);
  });

  it('rejects damaged or unknown records instead of treating them as a sign-out', () => {
    for (const invalid of [
      '{',
      '{"version":2}',
      '{"version":1,"deviceId":"pc","servers":[{}],"selectedIds":[]}',
    ]) {
      expect(() => decodeAccounts(invalid)).toThrow();
    }
  });
});
