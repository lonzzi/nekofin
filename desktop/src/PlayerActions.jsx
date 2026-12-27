import { usePlayer } from '@/components/player/PlayerContext';
import { formatTimeWorklet } from '@/lib/utils/duration';
import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export function GestureHandler() {
  const { controls } = usePlayer();
  const last = useRef(0);
  return (
    <Pressable
      accessible={false}
      style={StyleSheet.absoluteFill}
      onPress={() => {
        const now = Date.now();
        if (now - last.current < 320) {
          controls.fullScreen.onToggle();
          last.current = 0;
        } else {
          controls.toggleControlsVisibility();
          last.current = now;
        }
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
