import { beforeEach, expect, it, vi } from 'vitest';

import { openPlaybackCache } from './index';

const cache = vi.hoisted(() => ({
  open: vi.fn<() => Promise<string | null>>(),
  close: vi.fn(async () => {}),
  stats: vi.fn(),
  addListener: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('expo-crypto', () => ({ randomUUID: () => 'session' }));
vi.mock('expo-modules-core', () => ({ requireOptionalNativeModule: () => cache }));

const options = { url: 'https://media.test/video', connections: 2, sizeMB: 64 };
const local = 'http://127.0.0.1:9000/unique/stream';

beforeEach(() => {
  vi.clearAllMocks();
  cache.addListener.mockReturnValue({ remove: cache.remove });
});

it('uses only the player URL and falls back once even if both mpv and the cache fail', async () => {
  cache.open.mockResolvedValue(local);
  const ready = vi.fn();
  const retry = vi.fn();
  const dispose = openPlaybackCache(options, ready, retry);
  await vi.waitFor(() => expect(ready).toHaveBeenCalled());
  expect(cache.open).toHaveBeenCalledWith('session', options.url, 2, 64);
  const address = ready.mock.calls[0][0];
  expect(address.url).toBe(local);
  const failure = cache.addListener.mock.calls[0][1];
  failure({ id: 'old' });
  expect(retry).not.toHaveBeenCalled();
  failure({ id: 'session' });
  address.fallback();
  dispose?.();
  expect(retry).toHaveBeenCalledOnce();
  expect(cache.close).toHaveBeenCalledExactlyOnceWith('session');
  expect(cache.remove).toHaveBeenCalledOnce();
});

it('starts directly when the range probe fails without retrying the player', async () => {
  cache.open.mockRejectedValue(new Error('timeout'));
  const ready = vi.fn();
  const retry = vi.fn();
  openPlaybackCache(options, ready, retry);
  await vi.waitFor(() => expect(ready).toHaveBeenCalledExactlyOnceWith({ url: options.url }));
  expect(retry).not.toHaveBeenCalled();
  expect(cache.close).toHaveBeenCalledOnce();
});

it('binds samples to a live session and discards a snapshot completed after close', async () => {
  cache.open.mockResolvedValue(local);
  const ready = vi.fn();
  const retry = vi.fn();
  const dispose = openPlaybackCache(options, ready, retry);
  await vi.waitFor(() => expect(ready).toHaveBeenCalled());
  const { readStats } = ready.mock.calls[0][0];
  const sample = {
    totalBytes: 300,
    readOffset: 100,
    aheadBytes: 60,
    cachedBytes: 70,
    activeRequests: 1,
  };
  cache.stats.mockResolvedValue(sample);
  await expect(readStats()).resolves.toEqual(sample);
  expect(cache.stats).toHaveBeenCalledWith('session');
  const pending = readStats();
  dispose?.();
  await expect(pending).resolves.toBeNull();
  await expect(readStats()).resolves.toBeNull();
  expect(cache.stats).toHaveBeenCalledTimes(2);
  expect(retry).not.toHaveBeenCalled();
});

it('releases a pending probe on navigation and ignores its late result and errors', async () => {
  let resolve!: (url: string) => void;
  const pending = new Promise<string>((done) => {
    resolve = done;
  });
  cache.open.mockReturnValue(pending);
  const ready = vi.fn();
  const retry = vi.fn();
  const dispose = openPlaybackCache(options, ready, retry);
  dispose?.();
  resolve(local);
  await pending;
  await Promise.resolve();
  cache.addListener.mock.calls[0][1]({ id: 'session' });
  expect(ready).not.toHaveBeenCalled();
  expect(retry).not.toHaveBeenCalled();
  expect(cache.close).toHaveBeenCalledOnce();
  expect(cache.remove).toHaveBeenCalledOnce();
});
