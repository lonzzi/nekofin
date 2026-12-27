import { LANGUAGE_STORAGE_KEY, readLanguagePreference, resolveLanguage } from '@/lib/i18n/language';
import React, { createContext, useContext } from 'react';
import { TurboModuleRegistry, useColorScheme } from 'react-native';

import { i18n } from './platform';
import { useMMKVString } from './PlayerSettings';

export const Preferences = createContext(null);

const locale = TurboModuleRegistry.getEnforcing('NekofinSettingsForm').locale();

export function PreferencesProvider({ children }) {
  const [themePreference = 'system', setThemePreference] = useMMKVString('theme.preference');
  const [language, setLanguagePreference] = useMMKVString(LANGUAGE_STORAGE_KEY);
  const languagePreference = readLanguagePreference(language);
  const system = useColorScheme() ?? 'light';
  const colorScheme = themePreference === 'system' ? system : themePreference;
  i18n.resolvedLanguage = resolveLanguage(languagePreference, [locale]);
  return (
    <Preferences.Provider
      value={{
        themePreference,
        setThemePreference,
        colorScheme,
        languagePreference,
        setLanguagePreference,
        language: i18n.resolvedLanguage,
      }}
    >
      {children}
    </Preferences.Provider>
  );
}
export const useLanguagePreference = () => useContext(Preferences);
export const useThemePreference = () => useContext(Preferences);
export const useResolvedColorScheme = () => useThemePreference().colorScheme;
export const hasPlaybackCache = false;
export const usePictureInPicture = () => null;
export function useCustomSubtitleFonts() {
  const [family] = useMMKVString('playback.subtitleFont');
  return { selected: family && family !== 'auto' ? { family } : undefined };
}
