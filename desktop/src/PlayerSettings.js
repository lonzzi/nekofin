import { useCallback, useSyncExternalStore } from 'react';
import { TurboModuleRegistry } from 'react-native';

const preferences = TurboModuleRegistry.getEnforcing('NekofinPlayer');
const cache = new Map();
const listeners = new Set();
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Shared hooks use the MMKV interface. Mirror writes immediately for sibling
// controls while the native module commits the preference to HKCU.
export const storage = {
  getString(key) {
    if (!cache.has(key)) cache.set(key, preferences.readSetting(key) || undefined);
    return cache.get(key);
  },
  getBoolean(key) {
    const raw = storage.getString(key);
    return raw === undefined ? undefined : raw === 'true';
  },
  getNumber(key) {
    const n = Number(storage.getString(key));
    return Number.isFinite(n) ? n : undefined;
  },
  addOnValueChangedListener(listener) {
    return { remove: subscribe(listener) };
  },
  delete(key) {
    storage.set(key, '');
  },
  set(key, value) {
    const raw = String(value);
    if (cache.has(key) && cache.get(key) === (raw || undefined)) return;
    preferences.saveSetting(key, raw);
    cache.set(key, raw || undefined);
    for (const listener of listeners) listener(key);
  },
};

function usePreference(key, read) {
  const value = useSyncExternalStore(subscribe, () => read(key));
  const set = useCallback(
    (next) => {
      storage.set(key, typeof next === 'function' ? next(read(key)) : next);
    },
    [key, read],
  );
  return [value, set];
}
export const useMMKVBoolean = (key) => usePreference(key, storage.getBoolean);
export const useMMKVNumber = (key) => usePreference(key, storage.getNumber);
export const useMMKVString = (key) => usePreference(key, storage.getString);
