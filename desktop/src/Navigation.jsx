import { tabletDestinations } from '@/components/navigation/tabletDestinations';
import { ContentDimensionsProvider } from '@/hooks/useContentDimensions';
import { useAppTheme } from '@/lib/theme';
import React, { useEffect, useMemo, useState } from 'react';
import {
  DeviceEventEmitter,
  Pressable,
  Text,
  TurboModuleRegistry,
  useWindowDimensions,
  View,
} from 'react-native';

import { IconSymbol } from './Controls';
import { LinearGradient } from './Images';
import { FormVisibility } from './NativeSettings';
import { t } from './platform';
import { testServer } from './playback';
import { useLanguagePreference } from './Preferences';
import { useDesktop } from './runtime';

const destinations = tabletDestinations;
const shell = TurboModuleRegistry.getEnforcing('NekofinShell');

// Pass only display fields to WinUI. The session and its credentials stay in React.
function sidebarAccount(account, homeServerId) {
  const result = {
    name: account.name,
    type: account.type,
    username: account.username,
    selected: account.id === homeServerId,
    avatarUri: '',
  };
  if (account?.userAvatar) {
    try {
      const avatar = new URL(account.userAvatar);
      if (/^https?:$/.test(avatar.protocol) && avatar.origin === new URL(account.address).origin) {
        avatar.search = '?format=Jpg&quality=90&maxWidth=96&maxHeight=96';
        result.avatarUri = avatar.toString();
      }
    } catch {
      // PersonPicture can still show the account initials.
    }
  }
  return result;
}

export function TabletNavigation({ background, children }) {
  const theme = useAppTheme();
  const { language } = useLanguagePreference();
  const { width } = useWindowDimensions();
  const { activeTab, media, canGoBack, navigate, back, openFile, artwork, route, playing } =
    useDesktop();
  const narrow = width < 890;
  const [collapsed, setCollapsed] = useState(null);
  useEffect(() => setCollapsed(null), [narrow]);
  const compact = route.compact ?? collapsed ?? narrow;
  const overlay = narrow && !compact;
  const [native, setNative] = useState(true);
  const pane = compact ? 68 : Math.max(260, Math.min(280, Math.round(width * 0.23)));
  const account = media.currentServer;
  const grouped =
    activeTab === 'settings' ||
    (route.pathname === 'servers' && !account) ||
    route.pathname === '/(tabs)/(servers)/server-config/[serverId]' ||
    route.pathname === '/(tabs)/(servers)/server-accounts/[serverId]' ||
    route.pathname === '/(tabs)/(home)/carousel-libraries';
  const { activeServers, homeServerId, setHomeServer } = media;
  const sidebar = useMemo(
    () => activeServers.map((server) => sidebarAccount(server, homeServerId)),
    [activeServers, homeServerId],
  );
  const selected = destinations.findIndex((entry) => entry.key === activeTab);
  useEffect(() => {
    const listener = DeviceEventEmitter.addListener('nekofinShellCommand', (key) => {
      if (key === 'ready') return testServer?.report(19);
      if (key === 'toggle') return setCollapsed(!compact);
      if (narrow) setCollapsed(null);
      if (key === 'settings') navigate('settings');
      else if (key === 'file') openFile();
      else if (key.startsWith('server:')) {
        const server = activeServers[Number(key.slice(7))];
        if (server) {
          setHomeServer(server);
          navigate('home');
        }
      } else if (destinations[Number(key)]) navigate(destinations[Number(key)].key);
    });
    return () => listener.remove();
  }, [navigate, openFile, compact, narrow, activeServers, setHomeServer]);

  useEffect(() => {
    shell
      .update(
        playing ? 0 : pane,
        theme.isDark,
        playing || artwork,
        selected,
        [
          ...destinations.slice(0, 4).map((entry) => entry.title),
          t('media.media'),
          t('navigation.expandSidebar'),
          t('navigation.collapseSidebar'),
          language === 'en' ? 'Open local video' : '打开本地视频',
          t('navigation.settings'),
        ],
        sidebar,
      )
      .then(setNative);
  }, [pane, theme.isDark, artwork, selected, sidebar, playing, language]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: grouped
          ? theme.isDark
            ? '#1a1b1e'
            : '#f5f6f9'
          : (background ?? theme.colors.background),
        paddingLeft: native ? (overlay ? 68 : pane) : 0,
        flexDirection: 'row',
      }}
    >
      {!native && (
        <View
          style={{
            paddingTop: 40,
            paddingHorizontal: 12,
            gap: 18,
            backgroundColor: theme.colors.backgroundGrouped,
          }}
        >
          {destinations
            .filter((d) => account || d.key === 'servers' || d.key === 'settings')
            .map((d) => (
              <Pressable key={d.key} onPress={() => navigate(d.key)}>
                <Text
                  style={{ color: activeTab === d.key ? theme.colors.tint : theme.colors.text }}
                >
                  {d.title}
                </Text>
              </Pressable>
            ))}
          <Pressable onPress={openFile}>
            <Text style={{ color: theme.colors.text }}>本地视频</Text>
          </Pressable>
        </View>
      )}
      <ContentDimensionsProvider>
        <View style={{ flex: 1, paddingTop: artwork ? 0 : 38 }}>
          <FormVisibility.Provider value={!overlay || !native}>{children}</FormVisibility.Provider>
        </View>
        {artwork && (
          <LinearGradient
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 80 }}
            colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.12)', 'transparent']}
          />
        )}
        {canGoBack && !playing && (
          <Pressable
            testID="content-back-button"
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={back}
            style={({ pressed }) => ({
              position: 'absolute',
              top: artwork ? 42 : 39,
              left: artwork ? 20 : 12,
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 20,
              backgroundColor: artwork ? 'rgba(15,16,20,0.62)' : theme.colors.surface,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <IconSymbol
              name="chevron-back"
              size={20}
              color={artwork ? '#fff' : theme.colors.text}
            />
          </Pressable>
        )}
        {overlay && native && (
          <Pressable
            accessibilityLabel={t('navigation.collapseSidebar')}
            onPress={() => setCollapsed(true)}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.28)',
            }}
          />
        )}
      </ContentDimensionsProvider>
    </View>
  );
}
