import { usePlayer } from '@/components/player/PlayerContext';
import {
  derivePlayerSurfaceAction,
  DESKTOP_DOUBLE_CLICK_MS,
} from '@/components/player/playerControlModel';
import { t } from '@/lib/i18n';
import { formatTimeWorklet } from '@/lib/utils/duration';
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export function GestureHandler() {
  const { controls, playback } = usePlayer();
  const surface = derivePlayerSurfaceAction({
    ...controls,
    desktop: true,
    isPlaying: playback.isPlaying,
  });
  const pending = useRef(null);
  useEffect(() => () => clearTimeout(pending.current), []);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(surface.label)}
      testID="player-surface-play-pause"
      style={StyleSheet.absoluteFill}
      disabled={controls.isPanelOpen || controls.isDragging}
      onPress={(event) => {
        if (event.nativeEvent.code) {
          playback.onPlayPause();
          return;
        }
        // Resolve a double click before changing playback, just as on Mac.
        if (pending.current !== null) {
          clearTimeout(pending.current);
          pending.current = null;
          controls.fullScreen.onToggle();
          return;
        }
        pending.current = setTimeout(() => {
          pending.current = null;
          playback.onPlayPause();
        }, DESKTOP_DOUBLE_CLICK_MS);
      }}
    />
  );
}

export function SeekPreview() {
  const { controls } = usePlayer();
  if (!controls.isDragging) return null;
  return (
    <View pointerEvents="none" style={styles.preview}>
      <Text style={styles.time}>{formatTimeWorklet(controls.seekPreviewTime.value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: {
    alignSelf: 'center',
    position: 'absolute',
    bottom: 160,
    backgroundColor: 'rgba(15,17,22,0.8)',
    padding: 12,
    borderRadius: 12,
  },
  time: { color: 'white', fontSize: 16, fontVariant: ['tabular-nums'] },
});
