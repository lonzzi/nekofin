import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { useAppTheme } from '@/lib/theme';
import {
  BottomSheet,
  Button,
  Group,
  Host,
  NavigationStack,
  Toolbar,
  ToolbarItem,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityHidden,
  accessibilityLabel,
  createModifier,
  labelStyle,
  navigationBarTitleDisplayMode,
  navigationTitle,
  opacity,
  presentationBackground,
  presentationDetents,
  presentationDragIndicator,
  scrollEdgeEffectStyle,
  tint,
  zIndex,
} from '@expo/ui/swift-ui/modifiers';
import { requireNativeView } from 'expo';
import type { ReactNode } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { usePlayerPanelPresentation, type PlayerPanelHostProps } from './playerPanelPresentation';

const PlayerInspector =
  isMacCatalyst && Number.parseInt(String(Platform.Version), 10) >= 17
    ? requireNativeView<{
        children: ReactNode;
        isPresented: boolean;
        onDismiss: () => void;
        testID?: string;
      }>('NativeLayout', 'PlayerInspector')
    : null;

function inspectorPage(active: boolean) {
  return [opacity(active ? 1 : 0), zIndex(active ? 1 : 0), accessibilityHidden(!active)];
}

export function PlayerPanelHost(props: PlayerPanelHostProps) {
  const { t: tr } = useTranslation();
  const { visible, onDismiss, testID = 'player-panel-host' } = props;
  const theme = useAppTheme();
  const panel = usePlayerPanelPresentation(props);

  const content = (
    <NavigationStack
      modifiers={[
        ...(PlayerInspector
          ? []
          : [
              presentationDetents(['large']),
              presentationDragIndicator('visible'),
              presentationBackground(theme.colors.backgroundGrouped),
            ]),
        tint(theme.colors.tint),
      ]}
    >
      <Toolbar
        modifiers={[
          navigationTitle(panel.title),
          navigationBarTitleDisplayMode('inline'),
          scrollEdgeEffectStyle('soft', 'top'),
        ]}
      >
        {PlayerInspector ? (
          // Retain both native scroll views across panel changes. The search
          // field and its request lifecycle belong only to an active search.
          <ZStack>
            <Group modifiers={inspectorPage(panel.page === 'episodes')}>
              {props.pages.episodes}
            </Group>
            <Group modifiers={inspectorPage(panel.page === 'danmaku')}>{props.pages.danmaku}</Group>
            {props.page === 'danmakuSearch' ? props.pages.danmakuSearch : null}
          </ZStack>
        ) : (
          panel.children
        )}
        <Toolbar.Content>
          {panel.onBack ? (
            <ToolbarItem placement="topBarLeading">
              <Button
                label={tr('common.back')}
                systemImage="chevron.backward"
                onPress={panel.onBack}
                modifiers={[accessibilityLabel(tr('common.goBack'))]}
              />
            </ToolbarItem>
          ) : null}
          <ToolbarItem placement="topBarTrailing">
            <Button
              role="close"
              label={tr('common.close')}
              systemImage="xmark"
              onPress={onDismiss}
              modifiers={[
                labelStyle('iconOnly'),
                ...(PlayerInspector && visible ? [createModifier('nekofinDismissInspector')] : []),
                accessibilityLabel(tr('common.closeTitle', { title: panel.title })),
              ]}
            />
          </ToolbarItem>
        </Toolbar.Content>
      </Toolbar>
    </NavigationStack>
  );

  if (PlayerInspector) {
    return (
      <Host
        style={StyleSheet.absoluteFill}
        pointerEvents={visible ? 'auto' : 'none'}
        colorScheme={theme.colorScheme}
      >
        <PlayerInspector isPresented={visible} onDismiss={onDismiss} testID={testID}>
          {content}
        </PlayerInspector>
      </Host>
    );
  }

  return (
    <Host style={{ position: 'absolute' }} pointerEvents="none" colorScheme={theme.colorScheme}>
      <BottomSheet
        isPresented={visible}
        onIsPresentedChange={(presented) => {
          if (!presented) onDismiss();
        }}
        testID={testID}
      >
        {content}
      </BottomSheet>
    </Host>
  );
}
