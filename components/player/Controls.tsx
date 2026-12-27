import { isDesktop, isMacCatalyst } from '@/lib/platform';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomControls } from './BottomControls';
import { GestureHandler } from './GestureHandler';
import { LockControls } from './LockControls';
import { BottomOverlayGradient, ContentOverlayScrim, TopOverlayGradient } from './OverlayGradients';
import { DanmakuPanel } from './panels/DanmakuPanel';
import { DanmakuSearchPanel } from './panels/DanmakuSearchPanel';
import { EpisodePanel } from './panels/EpisodePanel';
import { PlayerPanelHost } from './panels/PlayerPanelHost';
import { usePlayer } from './PlayerContext';
import { SeekPreview } from './SeekPreview';
import { TopControls } from './TopControls';

function EpisodePage() {
  const { playback, panels } = usePlayer();
  const active = panels.active?.key === 'episodes';
  if (!active && !playback.episodes.length) return null;

  return (
    <EpisodePanel
      currentItemId={playback.currentItem?.id}
      episodes={playback.episodes}
      onSelectEpisode={panels.onEpisodeSelect}
      showArtwork={active}
    />
  );
}

function SearchPage() {
  const { panels } = usePlayer();
  return (
    <DanmakuSearchPanel
      ref={panels.searchRef}
      onCommentsLoaded={panels.onCommentsLoaded}
      onLoaded={panels.onDismiss}
      onNavigationChange={panels.onSearchNavigationChange}
    />
  );
}

// Playback ticks should update the data consumed by a page without asking
// SwiftUI to lay out the entire navigation stack and toolbar again.
const PanelHost = memo(PlayerPanelHost);
const pages = {
  episodes: <EpisodePage />,
  danmaku: <DanmakuPanel />,
  danmakuSearch: <SearchPage />,
};

export function Controls() {
  const { controls, panels } = usePlayer();
  const { isLocked, isPanelOpen, showControls } = controls;
  if (!controls.overlaysVisible) return null;

  return (
    <>
      <View
        // Keep the native toolbar mounted when a panel changes accessibility.
        collapsable={!isMacCatalyst}
        accessibilityElementsHidden={isPanelOpen}
        importantForAccessibility={isPanelOpen ? 'no-hide-descendants' : 'auto'}
        onLayout={controls.onLayout}
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
      >
        <GestureHandler />
        <View
          accessibilityElementsHidden={isLocked || !showControls}
          importantForAccessibility={isLocked || !showControls ? 'no-hide-descendants' : 'auto'}
          pointerEvents={isLocked ? 'none' : 'box-none'}
          style={[StyleSheet.absoluteFill, { zIndex: 10 }]}
        >
          <ContentOverlayScrim />
          <TopOverlayGradient compact={isDesktop} />
          <BottomOverlayGradient />
          <TopControls />
          <BottomControls />
          <SeekPreview />
        </View>
        <LockControls />
      </View>
      <PanelHost
        onBack={panels.canGoBack ? panels.onBack : undefined}
        onDismiss={panels.onDismiss}
        title={panels.title}
        page={panels.active?.key}
        pages={pages}
        visible={isPanelOpen}
      />
    </>
  );
}
