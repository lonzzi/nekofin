import { TurboModuleRegistry, type TurboModule } from 'react-native';

import { emptyAccounts, type Accounts } from './accounts';
import { decodeAccounts, encodeAccounts } from './accountSnapshot';
import { getDeviceId, restoreDeviceId } from './platform';

interface AccountStore extends TurboModule {
  read(): Promise<string>;
  write(snapshot: string): boolean;
}

const store = TurboModuleRegistry.getEnforcing<AccountStore>('NekofinAccountStore');

export async function loadAccounts(): Promise<Accounts> {
  const snapshot = await store.read();
  if (!snapshot) return emptyAccounts;
  const { accounts, deviceId } = decodeAccounts(snapshot);
  restoreDeviceId(deviceId);
  return accounts;
}

export function saveAccounts(accounts: Accounts): boolean {
  return store.write(encodeAccounts(accounts, getDeviceId()));
}
