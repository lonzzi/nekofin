import { useAppNavigation } from '@/hooks/useAppNavigation';
import { ContentDimensionsProvider } from '@/hooks/useContentDimensions';
import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { useOuterTheme } from '@/lib/theme/OuterTheme';
import { embeddedNavigationBar } from '@/modules/native-layout';
import { NativeTabSidebar } from '@/modules/native-layout/NativeTabSidebar.ios';
import {
  Button,
  Host,
  HStack,
  Image,
  Label,
  List,
  NavigationLink,
  NavigationSplitView,
  RNHostView,
  Section,
  Spacer,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import {
  background,
  buttonStyle,
  clipShape,
  foregroundStyle,
  frame,
  ignoreSafeArea,
  listStyle,
  navigationBarTitleDisplayMode,
  navigationSplitViewColumnWidth,
  navigationSplitViewStyle,
  navigationTitle,
  resizable,
  tag,
} from '@expo/ui/swift-ui/modifiers';
import { useSegments } from 'expo-router';
import { useCallback, useMemo, useState, type ComponentProps, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { isLibraryHome, tabletDestinationKey, tabletDestinations } from './tabletDestinations';
import { TabletSidebarContext } from './TabletSidebarContext';
import { useSidebarServers } from './useSidebarServers';

export function TabletNavigation({ children }: PropsWithChildren) {
  if (Platform.OS !== 'ios' || !Platform.isPad) return children;
  // The native tab host measures the full Catalyst window, including its sidebar.
  // SplitNavigation gives React Native the actual width of the detail pane.
  return !isMacCatalyst && Number.parseInt(Platform.Version, 10) >= 18 ? (
    <AdaptiveTabNavigation>{children}</AdaptiveTabNavigation>
  ) : (
    <SplitNavigation>{children}</SplitNavigation>
  );
}

function AdaptiveTabNavigation({ children }: PropsWithChildren) {
  const { t: tr } = useTranslation();
  const goToDestination = useAppNavigation();
  const segments = useSegments();
  const selected = tabletDestinationKey(segments);
  const { items, homeServerId, selectServer } = useSidebarServers();
  return (
    <NativeTabSidebar
      style={{ flex: 1 }}
      serversTitle={tr('navigation.servers')}
      servers={items}
      selectedServerId={selected === 'home' ? (homeServerId ?? '') : ''}
      onServerSelected={({ nativeEvent }) => {
        if (selectServer(nativeEvent.id)) {
          goToDestination('home');
        }
      }}
    >
      {children}
    </NativeTabSidebar>
  );
}

function SplitNavigation({ children }: PropsWithChildren) {
  const { t: tr } = useTranslation();
  const theme = useOuterTheme();
  const goToDestination = useAppNavigation();
  const segments = useSegments();
  const selected = tabletDestinationKey(segments);
  // Catalyst aligns the window toolbar with the split, even under a full-screen player.
  const playingOnMac = isMacCatalyst && segments[0] === 'player';
  const { items: servers, homeServerId, selectServer } = useSidebarServers();
  const [visibility, setVisibility] =
    useState<ComponentProps<typeof NavigationSplitView>['columnVisibility']>('all');
  const [compactColumn, setCompactColumn] =
    useState<ComponentProps<typeof NavigationSplitView>['preferredCompactColumn']>('detail');
  const showSidebar = useCallback(() => {
    setVisibility('all');
    setCompactColumn('sidebar');
  }, [setVisibility, setCompactColumn]);
  const toggleSidebar = useCallback(() => {
    if (visibility === 'detailOnly') return showSidebar();
    setVisibility('detailOnly');
    setCompactColumn('detail');
  }, [visibility, showSidebar, setVisibility, setCompactColumn]);
  const sidebar = useMemo(
    () => ({ isCollapsed: visibility === 'detailOnly', showSidebar, toggleSidebar }),
    [visibility, showSidebar, toggleSidebar],
  );

  return (
    <TabletSidebarContext value={sidebar}>
      <Host style={{ flex: 1 }} colorScheme={theme.colorScheme} seedColor={theme.colors.tint}>
        <NavigationSplitView
          columnVisibility={playingOnMac ? 'detailOnly' : visibility}
          onColumnVisibilityChange={playingOnMac ? undefined : setVisibility}
          preferredCompactColumn={compactColumn}
          onPreferredCompactColumnChange={setCompactColumn}
          modifiers={[navigationSplitViewStyle('balanced')]}
        >
          <NavigationSplitView.Sidebar>
            <List
              selection={[selected]}
              onSelectionChange={([key]) => {
                const destination = tabletDestinations.find((entry) => entry.key === key);
                if (destination) {
                  goToDestination(destination.key);
                  setCompactColumn('detail');
                }
              }}
              modifiers={[
                listStyle('sidebar'),
                ...(isMacCatalyst && isLibraryHome(segments)
                  ? [embeddedNavigationBar()]
                  : [navigationTitle('NekoFin'), navigationBarTitleDisplayMode('large')]),
                navigationSplitViewColumnWidth({ min: 260, ideal: 280, max: 320 }),
              ]}
            >
              <Section title={tr('media.media')}>
                {tabletDestinations.map((entry) => (
                  <NavigationLink key={entry.key} value={entry.key} modifiers={[tag(entry.key)]}>
                    <Label title={entry.title} systemImage={entry.icon} />
                  </NavigationLink>
                ))}
              </Section>
              {servers.length ? (
                <Section title={tr('navigation.servers')}>
                  {servers.map((server) => (
                    <Button
                      key={server.id}
                      onPress={() => {
                        if (!selectServer(server.id)) return;
                        goToDestination('home');
                        setCompactColumn('detail');
                      }}
                      modifiers={[buttonStyle('plain')]}
                    >
                      <HStack spacing={12}>
                        {server.avatarUri ? (
                          <Image
                            uiImage={server.avatarUri}
                            modifiers={[
                              resizable(),
                              frame({ width: 28, height: 28 }),
                              clipShape('circle'),
                            ]}
                          />
                        ) : (
                          <Image
                            systemName="externaldrive"
                            color={server.type === 'emby' ? '#34C759' : '#8B5CF6'}
                            modifiers={[frame({ width: 28, height: 28 })]}
                          />
                        )}
                        <Text modifiers={[foregroundStyle(theme.colors.text)]}>{server.name}</Text>
                        <Spacer />
                        {homeServerId === server.id ? (
                          <Image systemName="checkmark" size={14} color={theme.colors.tint} />
                        ) : null}
                      </HStack>
                    </Button>
                  ))}
                </Section>
              ) : null}
            </List>
          </NavigationSplitView.Sidebar>
          <NavigationSplitView.Detail>
            <VStack
              modifiers={[
                embeddedNavigationBar(),
                // UIKit owns the detail's safe areas, including its navigation bar.
                // Insetting its host here makes UIKit add a second toolbar margin.
                background(theme.colors.backgroundGrouped, { ignoresSafeAreaEdges: 'vertical' }),
                ignoreSafeArea({ regions: 'container', edges: 'vertical' }),
              ]}
            >
              <RNHostView>
                <SafeAreaProvider style={{ flex: 1 }}>
                  <ContentDimensionsProvider>{children}</ContentDimensionsProvider>
                </SafeAreaProvider>
              </RNHostView>
            </VStack>
          </NavigationSplitView.Detail>
        </NavigationSplitView>
      </Host>
    </TabletSidebarContext>
  );
}
