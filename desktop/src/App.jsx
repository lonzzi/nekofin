import Episode from '@/app/(tabs)/(favorites,home,search,servers)/episode/index';
import Movie from '@/app/(tabs)/(favorites,home,search,servers)/movie/[id]';
import Series from '@/app/(tabs)/(favorites,home,search,servers)/series/[id]';
import Favorites from '@/app/(tabs)/(favorites)/index';
import CarouselLibraries from '@/app/(tabs)/(home)/carousel-libraries';
import Folder from '@/app/(tabs)/(home)/folder/[id]';
import Home from '@/app/(tabs)/(home)/index';
import ViewAll from '@/app/(tabs)/(home)/view-all/[type]';
import Search from '@/app/(tabs)/(search)/(root)/index';
import AddServer from '@/app/(tabs)/(servers)/add-server/[serverType]';
import Servers from '@/app/(tabs)/(servers)/index';
import ServerAccounts from '@/app/(tabs)/(servers)/server-accounts/[serverId]';
import ServerConfig from '@/app/(tabs)/(servers)/server-config/[serverId]';
import AudioSettings from '@/app/(tabs)/(settings)/audio';
import DanmakuSettings from '@/app/(tabs)/(settings)/danmaku';
import DanmakuEditor from '@/app/(tabs)/(settings)/danmaku-source/[id]';
import DanmakuSources from '@/app/(tabs)/(settings)/danmaku-sources';
import Settings from '@/app/(tabs)/(settings)/index';
import PlaybackSettings from '@/app/(tabs)/(settings)/playback';
import { PlayerWindowPortal } from '@/components/player/PlayerWindowSurface';
import { OpenPlayerWindowContext } from '@/hooks/useOpenPlayer';
import { DanmakuSettingsProvider } from '@/lib/contexts/DanmakuSettingsContext';
import { DanmakuSourcesProvider } from '@/lib/contexts/DanmakuSourcesContext';
import { getActiveServerAccounts } from '@/lib/serverAccounts';
import { useAppTheme } from '@/lib/theme';
import { deleteCachedApiForServer } from '@/services/media/jellyfin';
import { parsePlaybackSelection } from '@/services/media/playbackSelection';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  DeviceEventEmitter,
  Pressable,
  Text,
  TurboModuleRegistry,
  View,
} from 'react-native';

import { accountsReducer, emptyAccounts } from './accounts';
import { loadAccounts, saveAccounts } from './accountStore';
import { connect, openSession } from './media';
import { TabletNavigation } from './Navigation';
import { player, testItem, testServer } from './playback';
import { Preferences, PreferencesProvider, useLanguagePreference } from './Preferences';
import { Desktop, Notifications, toast } from './runtime';
import { VideoPlayer } from './VideoPlayer';
import { AboutSettings, CacheSettings, SubtitleFonts } from './WindowsSettings';

const playerWindow = TurboModuleRegistry.getEnforcing('NekofinPlayerWindow');

const settingsScreens = {
  settings: Settings,
  '/playback': PlaybackSettings,
  '/audio': AudioSettings,
  '/danmaku': DanmakuSettings,
  '/(tabs)/(settings)/danmaku-sources': DanmakuSources,
  '/(tabs)/(settings)/danmaku-source/[id]': DanmakuEditor,
  '/subtitle-fonts': SubtitleFonts,
  '/cache': CacheSettings,
  '/about': AboutSettings,
};
const screens = {
  ...settingsScreens,
  home: Home,
  servers: Servers,
  favorites: Favorites,
  search: Search,
  '/(tabs)/(servers)/add-server/[serverType]': AddServer,
  '/(tabs)/(servers)/server-accounts/[serverId]': ServerAccounts,
  '/(tabs)/(servers)/server-config/[serverId]': ServerConfig,
  '/(tabs)/(home)/carousel-libraries': CarouselLibraries,
  '/(tabs)/(home)/view-all/[type]': ViewAll,
  '/(tabs)/(home)/folder/[id]': Folder,
  '/(tabs)/(servers)/folder/[id]': Folder,
  '/movie/[id]': Movie,
  '/series/[id]': Series,
  '/episode': Episode,
};

function Host() {
  const theme = useAppTheme();
  const preferences = useLanguagePreference();
  const { language } = preferences;
  const [background, setBackground] = useState();
  const [accounts, dispatch] = useReducer(accountsReducer, emptyAccounts);
  // Null until storage was successfully read. Never overwrite a saved login
  // with the initial empty render, or with state from a verification run.
  const persisted = useRef(null);
  useLayoutEffect(() => {
    if (!persisted.current || persisted.current === accounts) return;
    if (saveAccounts(accounts)) {
      persisted.current = accounts;
    } else {
      toast.error('保存账号失败，重启后可能会恢复到之前的登录状态。');
    }
  }, [accounts]);
  const { servers, selectedIds, currentId, homeServerId } = accounts;
  const activeServers = useMemo(
    () => getActiveServerAccounts(servers, selectedIds),
    [servers, selectedIds],
  );
  const current = servers.find((server) => server.id === currentId);
  const session = useMemo(() => (current ? openSession(current) : null), [current]);
  const refreshServerInfo = useCallback(
    async (id) => {
      const server = servers.find((s) => s.id === id);
      if (!server) return;
      let user;
      try {
        user = await openSession(server).adapter.getUserInfo({ userId: server.userId });
      } catch (error) {
        if (error?.response?.status === 401)
          toast.error(
            `${server.username} 的登录已失效，请在「切换账号」的「管理账号」中重新登录。`,
          );
        return;
      }
      dispatch({
        type: 'profile',
        server,
        username: user.name || server.username,
        userAvatar: user.avatar || '',
      });
    },
    [servers],
  );
  const [stack, setStack] = useState([{ pathname: 'servers' }]);
  const [checking, setChecking] = useState(true);
  const pendingLayout = useRef(null);
  const [video, setVideo] = useState(null);
  // Keep the active stream pinned to the original session while browsing another server.
  const launch = useCallback(async (request) => {
    try {
      await playerWindow.show();
      setVideo(request);
    } catch {
      testServer?.report(0);
      toast.error('无法打开播放窗口');
    }
  }, []);
  const openVideo = useCallback(
    ({ server, params }) => {
      void launch({
        session: openSession(server),
        itemId: params.itemId,
        selection: parsePlaybackSelection(params),
      });
    },
    [launch],
  );
  const closeVideo = useCallback(() => {
    setVideo(null);
    playerWindow.hide();
  }, []);
  useEffect(() => {
    const closed = DeviceEventEmitter.addListener('nekofinPlayerWindowClosed', () =>
      setVideo(null),
    );
    return () => closed.remove();
  }, []);
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60000, retry: 1 } } }),
  );
  const route = stack[stack.length - 1],
    screen = route.pathname;
  const signIn = useCallback(
    (info) => {
      client.clear();
      dispatch({ type: 'login', info, now: Date.now() });
      setStack([{ pathname: 'home' }]);
      testServer?.report(1);
    },
    [client],
  );
  useEffect(() => {
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      const data = event.query?.state.data;
      if (
        event.type === 'updated' &&
        event.action?.type === 'success' &&
        Array.isArray(data) &&
        data.length
      ) {
        testServer?.report(2);
        unsubscribe();
      }
    });
    function mount(destination) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Screen layout timed out')), 12000);
        pendingLayout.current = {
          destination,
          complete: () => {
            clearTimeout(timeout);
            resolve();
          },
        };
        const root = destination.pathname in settingsScreens ? 'settings' : 'home';
        setStack(
          destination.pathname.startsWith('/') ? [{ pathname: root }, destination] : [destination],
        );
        setChecking(false);
      });
    }
    async function restore() {
      const account = await testServer?.take();
      if (account?.verifyPackage) {
        setChecking(false);
        const { sampleComments } = require('../tests/danmaku.live');
        await launch({ title: 'NekoFin', probe: true, sampleComments });
        return;
      }
      if (!account?.screens && !account?.probe && !account?.preview) {
        try {
          const saved = await loadAccounts();
          persisted.current = saved;
          if (saved.currentId) {
            dispatch({ type: 'restore', accounts: saved });
            setStack([{ pathname: 'home' }]);
          }
        } catch {
          toast.error('无法读取保存的账号。本次运行不会覆盖原有登录记录。');
        }
      }
      if (!account?.address) return;
      if (account.screens) {
        await mount({ pathname: 'servers' });
        testServer?.report(18);
      }
      const connected = await connect(
        'jellyfin',
        account.address,
        account.username,
        account.password,
      );
      signIn(connected.server);
      setChecking(false);
      if (account.probe || account.preview) {
        await launch({
          session: connected,
          itemId: account.previewItem || (await testItem(connected)),
          probe: account.probe,
          preview: account.preview,
        });
      }
      if (account.screens) {
        const { verifyScreens } = require('../tests/screens.live');
        await verifyScreens(connected, client, mount);
      }
    }
    restore()
      .catch(() => {
        testServer?.report(0);
        toast.error('无法完成测试，请检查服务器或播放器。');
      })
      .finally(() => setChecking(false));
    return unsubscribe;
  }, [client, signIn, launch]);

  const navigation = useMemo(() => {
    const navigate = (pathname) => setStack([{ pathname }]);
    const back = () => setStack((routes) => (routes.length > 1 ? routes.slice(0, -1) : routes));
    async function openFile() {
      try {
        const title = await player().pick();
        if (title) await launch({ title });
      } catch {
        toast.error('无法打开本地视频文件。');
      }
    }
    const push = (destination) => {
      const next = typeof destination === 'string' ? { pathname: destination } : destination;
      if (!Object.prototype.hasOwnProperty.call(screens, next.pathname)) {
        toast.info('此功能尚未移植到 Windows');
        return;
      }
      setStack((routes) => [...routes, next]);
    };
    const media = {
      currentServer: session?.server ?? null,
      currentApi: session?.adapter.getApi(),
      isInitialized: !checking,
      servers,
      activeServers,
      homeServerId,
      refreshServerInfo,
      addServer: async (info) => signIn(info),
      updateServer: async (id, info) => {
        deleteCachedApiForServer(id);
        signIn(info);
      },
      setHomeServer: (server) => dispatch({ type: 'home', id: server?.id ?? null }),
      setCurrentServer: (server) => dispatch({ type: 'current', id: server.id }),
      selectServerAccount: (server) => {
        if (!activeServers.some((s) => s.id === server.id)) client.clear();
        dispatch({ type: 'select', id: server.id });
      },
      removeServer: async (id) => {
        client.clear();
        deleteCachedApiForServer(id);
        dispatch({ type: 'remove', id });
        if (servers.length === 1) navigate('servers');
      },
    };
    return {
      screen,
      activeTab: stack[0].pathname,
      artwork:
        screen === 'home' ||
        screen === '/episode' ||
        screen === '/movie/[id]' ||
        screen === '/series/[id]',
      route,
      setBackground,
      router: {
        push,
        back,
        setParams: (params) =>
          setStack((routes) => {
            const top = routes.at(-1);
            return [...routes.slice(0, -1), { ...top, params: { ...top.params, ...params } }];
          }),
      },
      navigate,
      back,
      canGoBack: stack.length > 1,
      media,
      openFile,
    };
  }, [
    session,
    checking,
    screen,
    route,
    launch,
    stack,
    servers,
    activeServers,
    homeServerId,
    refreshServerInfo,
    signIn,
    client,
  ]);

  const Screen = screens[screen];
  const homeKey = screen === 'home' ? (homeServerId ?? activeServers.map((s) => s.id)) : null;
  return (
    <QueryClientProvider client={client}>
      <OpenPlayerWindowContext value={openVideo}>
        <Desktop.Provider value={navigation}>
          <View style={{ flex: 1 }}>
            <TabletNavigation background={background}>
              <Notifications theme={theme} />
              {checking ? (
                <ActivityIndicator style={{ flex: 1 }} size="large" color={theme.colors.tint} />
              ) : (
                <View
                  key={JSON.stringify([route, homeKey, language])}
                  style={{ flex: 1 }}
                  onLayout={({ nativeEvent: { layout } }) => {
                    if (layout.width <= 0 || layout.height <= 0) return;
                    if (pendingLayout.current?.destination === route) {
                      pendingLayout.current.complete();
                      pendingLayout.current = null;
                    } else testServer?.report(screen === 'home' ? 5 : 7);
                  }}
                >
                  <Screen />
                </View>
              )}
            </TabletNavigation>
          </View>
        </Desktop.Provider>
      </OpenPlayerWindowContext>
      {video && (
        <PlayerWindowPortal>
          <Preferences.Provider value={preferences}>
            <Desktop.Provider value={navigation}>
              <VideoPlayer
                key={JSON.stringify([
                  video.session?.server.id,
                  video.itemId,
                  video.title,
                  video.selection,
                ])}
                request={video}
                session={video.session}
                close={closeVideo}
                changeEpisode={(itemId) => setVideo({ itemId, session: video.session })}
              />
            </Desktop.Provider>
          </Preferences.Provider>
        </PlayerWindowPortal>
      )}
    </QueryClientProvider>
  );
}

export default class App extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    testServer?.report(0);
  }
  render() {
    if (this.state.failed)
      return (
        <Pressable
          onPress={() => this.setState({ failed: false })}
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'white',
          }}
        >
          <Text style={{ color: 'black' }}>界面加载失败，点击重试</Text>
        </Pressable>
      );
    return (
      <PreferencesProvider>
        <DanmakuSettingsProvider>
          <DanmakuSourcesProvider>
            <Host />
          </DanmakuSourcesProvider>
        </DanmakuSettingsProvider>
      </PreferencesProvider>
    );
  }
}
