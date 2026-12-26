import { useTranslation } from '@/lib/i18n';
import type { PlaybackCacheStats } from '@/lib/playbackCache';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { MediaInfo } from 'expo-mpv';
import { useEffect, useState, type RefObject } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  derivePlaybackInfoBadges,
  derivePlaybackInfoSummary,
  playbackCacheDetails,
} from './playbackInfo';
import { usePlayer } from './PlayerContext';
import { PlayerGlassSurface } from './PlayerGlassSurface';

export function PlaybackInfoBadges({
  cacheSample,
}: {
  cacheSample: RefObject<PlaybackCacheStats | null>;
}) {
  const { t: tr } = useTranslation();
  const {
    playback: { playbackSourceInfo, readPlaybackMediaInfo, cacheInfo, bufferedProgress, duration },
    controls: { showControls, fadeAnim, clearControlsTimeout, hideControlsWithDelay },
  } = usePlayer();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [sample, setSample] = useState<{
    reader: typeof readPlaybackMediaInfo;
    info: MediaInfo;
  } | null>(null);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!showControls || !foreground || !readPlaybackMediaInfo) return;
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const info = await readPlaybackMediaInfo();
        if (!cancelled && info)
          setSample((previous) =>
            previous?.reader === readPlaybackMediaInfo &&
            JSON.stringify(previous.info) === JSON.stringify(info)
              ? previous
              : { reader: readPlaybackMediaInfo, info },
          );
      } catch {
        /* Optional diagnostics must not interrupt playback. */
      }
      if (!cancelled) timeout = setTimeout(refresh, 1000);
    };
    void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [showControls, foreground, readPlaybackMediaInfo]);
  if (!playbackSourceInfo) return null;
  const info = sample?.reader === readPlaybackMediaInfo ? sample?.info : null;
  const badges = derivePlaybackInfoBadges(playbackSourceInfo, info);
  const summary = derivePlaybackInfoSummary(badges, cacheInfo);
  const showDetails = () => {
    clearControlsTimeout();
    const details = badges.map((badge) => badge.accessibilityLabel);
    details.splice(
      1,
      0,
      ...playbackCacheDetails(
        cacheInfo,
        cacheSample.current,
        bufferedProgress?.get() ?? 0,
        duration,
      ),
    );
    Alert.alert(
      tr('player.playbackInformation'),
      details.join('\n'),
      [{ text: tr('common.done'), onPress: hideControlsWithDelay }],
      { cancelable: true, onDismiss: hideControlsWithDelay },
    );
  };
  return (
    <PlayerGlassSurface fadeProgress={fadeAnim} visible={showControls} style={styles.surface}>
      <Pressable
        accessible={showControls}
        accessibilityElementsHidden={!showControls}
        importantForAccessibility={showControls ? 'auto' : 'no-hide-descendants'}
        accessibilityRole="button"
        accessibilityLabel={summary.map((badge) => badge.accessibilityLabel).join('，')}
        accessibilityHint={tr('player.viewFullPlaybackInformation')}
        onPress={showDetails}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        testID="player-playback-info"
      >
        {summary.map((badge, index) => (
          <View key={badge.key} style={styles.field}>
            {index > 0 ? <View style={styles.separator} /> : null}
            {badge.key === 'method' ? (
              <Ionicons name="server-outline" color="rgba(255,255,255,0.8)" size={12} />
            ) : null}
            <Text maxFontSizeMultiplier={1.4} style={styles.text}>
              {badge.text}
            </Text>
          </View>
        ))}
        <Ionicons name="information-circle-outline" color="rgba(255,255,255,0.65)" size={14} />
      </Pressable>
    </PlayerGlassSurface>
  );
}
const styles = StyleSheet.create({
  surface: { alignSelf: 'flex-start', maxWidth: '100%' },
  row: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  field: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  separator: { width: 2, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.45)' },
  pressed: { opacity: 0.7 },
  text: {
    color: 'rgba(255,255,255,0.94)',
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
