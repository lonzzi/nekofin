import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePlayerSeekSettings } from '@/hooks/usePlayerSeekSettings';
import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import { requireNativeView } from 'expo';
import * as Haptics from 'expo-haptics';
import { useCallback, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeSyntheticEvent,
} from 'react-native';

import { usePlayer } from './PlayerContext';
import { getNormalizedSeekPosition } from './playerControlModel';
import { PlayerGlassSurface } from './PlayerGlassSurface';
import { useOverlayInsets } from './useOverlayInsets';

const PlayerKeyCommands = isMacCatalyst
  ? requireNativeView<{
      panelOpen: boolean;
      onPlayerCommand: (
        event: NativeSyntheticEvent<{ action: 'toggle' | 'forward' | 'backward' | 'dismiss' }>,
      ) => void;
    }>('NativeLayout', 'PlayerKeyCommandsView')
  : null;

export function TransportControls() {
  const { t: tr } = useTranslation();
  const { isCompact } = useOverlayInsets();
  const { backwardSeconds, forwardSeconds } = usePlayerSeekSettings();
  const {
    playback: {
      canSeek,
      currentTime,
      duration,
      hasNextEpisode,
      hasPreviousEpisode,
      isMovie,
      isPlaying,
      onNextEpisode,
      onPlayPause,
      onPreviousEpisode,
      onSeek,
    },
    panels,
    controls: {
      fadeAnim,
      hideControlsWithDelay,
      showControls,
      setShowControls,
      isLocked,
      isPanelOpen,
      isDragging,
    },
  } = usePlayer();

  const seekBy = useCallback(
    (offset: number) => {
      const position = getNormalizedSeekPosition({
        currentTimeMs: currentTime.get(),
        durationMs: duration,
        offsetMs: offset,
      });
      if (position == null) return;
      onSeek(position);
      void Haptics.selectionAsync();
      hideControlsWithDelay();
    },
    [currentTime, duration, hideControlsWithDelay, onSeek],
  );

  const handlePlayPause = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPlayPause();
    hideControlsWithDelay();
  }, [hideControlsWithDelay, onPlayPause]);

  const handleEpisodeChange = useCallback(
    (direction: 'previous' | 'next') => {
      void Haptics.selectionAsync();
      if (direction === 'previous') {
        onPreviousEpisode?.();
      } else {
        onNextEpisode?.();
      }
      hideControlsWithDelay();
    },
    [hideControlsWithDelay, onNextEpisode, onPreviousEpisode],
  );

  const groupHeight = isCompact ? 44 : 48;
  const sideButtonWidth = isCompact ? 44 : 46;
  const playButtonWidth = isCompact ? 52 : 56;
  const coreGroupWidth = sideButtonWidth * 2 + playButtonWidth;
  const episodeGroupWidth = sideButtonWidth * 2;

  return (
    <View pointerEvents={showControls ? 'box-none' : 'none'} style={styles.container}>
      {PlayerKeyCommands && !isLocked && !isDragging ? (
        <PlayerKeyCommands
          key={isPanelOpen ? 'panel' : 'transport'}
          panelOpen={isPanelOpen}
          onPlayerCommand={({ nativeEvent: { action } }) => {
            if (action === 'dismiss') return panels.onDismiss();
            if (isPanelOpen) return;
            setShowControls(true);
            if (action === 'toggle') handlePlayPause();
            else if (canSeek)
              seekBy(action === 'forward' ? forwardSeconds * 1000 : -backwardSeconds * 1000);
          }}
        />
      ) : null}
      <View style={styles.cluster}>
        <PlayerGlassSurface
          contentStyle={styles.surfaceContent}
          fadeProgress={fadeAnim}
          fallbackBackgroundColor="rgba(13,15,19,0.64)"
          isInteractive={false}
          radius={groupHeight / 2}
          style={{ height: groupHeight, width: coreGroupWidth }}
          surfaceStyle={styles.surfaceFill}
          tintColor="rgba(8,10,14,0.2)"
          visible={showControls}
        >
          <View style={styles.group}>
            <TransportButton
              disabled={!canSeek}
              icon={
                <SeekIcon
                  direction="backward"
                  seconds={backwardSeconds}
                  size={isCompact ? 21 : 23}
                />
              }
              height={groupHeight}
              label={tr('player.skipBackward', { seconds: backwardSeconds })}
              onPress={() => seekBy(-backwardSeconds * 1000)}
              width={sideButtonWidth}
            />
            <TransportButton
              emphasized
              disabled={false}
              icon={
                <IconSymbol
                  name={isPlaying ? 'pause.fill' : 'play.fill'}
                  size={isCompact ? 25 : 27}
                  color="#fff"
                  style={!isPlaying && styles.playIcon}
                  weight="semibold"
                />
              }
              height={groupHeight}
              label={isPlaying ? tr('player.pause') : tr('player.play')}
              onPress={handlePlayPause}
              width={playButtonWidth}
            />
            <TransportButton
              disabled={!canSeek}
              icon={
                <SeekIcon direction="forward" seconds={forwardSeconds} size={isCompact ? 21 : 23} />
              }
              height={groupHeight}
              label={tr('player.skipForward', { seconds: forwardSeconds })}
              onPress={() => seekBy(forwardSeconds * 1000)}
              width={sideButtonWidth}
            />
          </View>
        </PlayerGlassSurface>

        {!isMovie && (
          <PlayerGlassSurface
            contentStyle={styles.surfaceContent}
            fadeProgress={fadeAnim}
            fallbackBackgroundColor="rgba(13,15,19,0.56)"
            isInteractive={false}
            radius={groupHeight / 2}
            style={{ height: groupHeight, width: episodeGroupWidth }}
            surfaceStyle={styles.surfaceFill}
            tintColor="rgba(8,10,14,0.12)"
            visible={showControls}
          >
            <View style={styles.group}>
              <TransportButton
                disabled={!hasPreviousEpisode}
                icon={
                  <IconSymbol
                    name="backward.end.fill"
                    size={isCompact ? 17 : 19}
                    color="rgba(255,255,255,0.76)"
                    weight="medium"
                  />
                }
                height={groupHeight}
                label={tr('player.previousEpisode')}
                onPress={() => handleEpisodeChange('previous')}
                width={sideButtonWidth}
              />
              <TransportButton
                disabled={!hasNextEpisode}
                icon={
                  <IconSymbol
                    name="forward.end.fill"
                    size={isCompact ? 17 : 19}
                    color="rgba(255,255,255,0.76)"
                    weight="medium"
                  />
                }
                height={groupHeight}
                label={tr('player.nextEpisode')}
                onPress={() => handleEpisodeChange('next')}
                width={sideButtonWidth}
              />
            </View>
          </PlayerGlassSurface>
        )}
      </View>
    </View>
  );
}

function SeekIcon({
  direction,
  seconds,
  size,
}: {
  direction: 'backward' | 'forward';
  seconds: number;
  size: number;
}) {
  return (
    <View style={{ width: size, height: size }}>
      <IconSymbol
        name={direction === 'backward' ? 'gobackward' : 'goforward'}
        size={size}
        color="#fff"
        weight="medium"
        style={
          direction === 'forward' && Platform.OS !== 'ios'
            ? { transform: [{ scaleX: -1 }] }
            : undefined
        }
      />
      <Text
        style={{
          position: 'absolute',
          top: size * 0.3,
          left: 0,
          right: 0,
          textAlign: 'center',
          color: '#fff',
          fontSize: size * 0.37,
          fontWeight: '700',
        }}
      >
        {seconds}
      </Text>
    </View>
  );
}

function TransportButton({
  disabled,
  emphasized = false,
  height,
  icon,
  label,
  onPress,
  width,
}: {
  disabled: boolean;
  emphasized?: boolean;
  height: number;
  icon: ReactNode;
  label: string;
  onPress: () => void;
  width: number;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.transportButton,
        { borderRadius: height / 2, height, width },
        pressed && styles.pressed,
        pressed && emphasized && styles.emphasizedPressed,
        disabled && styles.disabled,
      ]}
    >
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 0,
    justifyContent: 'center',
  },
  cluster: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  group: {
    alignItems: 'center',
    flexDirection: 'row',
    height: '100%',
  },
  transportButton: {
    alignItems: 'center',
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  surfaceFill: {
    flex: 1,
  },
  surfaceContent: {
    height: '100%',
  },
  playIcon: {
    transform: [{ translateX: 1 }],
  },
  pressed: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    opacity: 0.82,
  },
  emphasizedPressed: {
    transform: [{ scale: 0.94 }],
  },
  disabled: {
    opacity: 0.34,
  },
});
