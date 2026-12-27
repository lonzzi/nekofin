import en from '../../lib/i18n/locales/en.json';
import zhHans from '../../lib/i18n/locales/zh-Hans.json';

const zh = { ...zhHans, 'home.accountMenuAccessibilityLabel': '{{value}}，切换账号和首页视图' };
export const resources = {
  'zh-Hans': { translation: zh },
  en: {
    translation: {
      ...en,
      'home.accountMenuAccessibilityLabel': '{{value}}, switch account and home view',
    },
  },
};

// Keep shared translations available without the Expo localization / MMKV runtime.
export function t(key: string, values: Record<string, unknown> = {}) {
  const messages: Record<string, string> = resources[i18n.resolvedLanguage].translation;
  return (messages[key] ?? zh[key as keyof typeof zh] ?? key).replace(
    /\{\{(\w+)\}\}/g,
    (tag, field) => String(values[field] ?? tag),
  );
}

export const i18n: { resolvedLanguage: keyof typeof resources } = { resolvedLanguage: 'zh-Hans' };
export const useTranslation = () => ({ t, i18n });

// Restore this before creating the first media client. Jellyfin reuses its
// device information for the lifetime of the process.
let deviceId = 'nekofin-win-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
export const getDeviceId = () => deviceId;
export function restoreDeviceId(id: string) {
  deviceId = id;
}
