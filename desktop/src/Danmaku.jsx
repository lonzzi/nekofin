import { DanmakuLayer } from '@/components/player/DanmakuLayer';
import { calculateDanmakuScrollTrajectory } from '@/components/player/danmakuLayout';
import { useDanmakuSettings } from '@/lib/contexts/DanmakuSettingsContext';
import { useDanmakuSources } from '@/lib/contexts/DanmakuSourcesContext';
import { DANDAN_COMMENT_MODE } from '@/services/dandanplay';
import { getDanmakuByItem, resolveDanmakuSelection } from '@/services/danmaku';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';

export function useDanmaku(item, currentTime, state, viewport) {
  const { settings, setSettings } = useDanmakuSettings();
  const { sources, sourceSettings } = useDanmakuSources();
  const layer = useRef(null);
  const [data, setData] = useState();
  const [selection, setSelection] = useState(sourceSettings.mode);
  const job = useRef(null);
  const loadedFor = useRef(null);
  const pendingSeek = useRef(false);
  const enabled = useMemo(() => sources.filter((s) => s.enabled && s.baseUrl), [sources]);
  useEffect(() => {
    if (!settings.enabled || !item || !enabled.length || loadedFor.current === enabled) return;
    const request = new AbortController();
    job.current = request;
    getDanmakuByItem(item, item.raw?.OriginalTitle, enabled, request.signal)
      .then((result) => {
        if (!request.signal.aborted) {
          if (result.tracks?.length) loadedFor.current = enabled;
          setData(result);
        }
      })
      .catch(() => {
        if (!request.signal.aborted)
          setData({ comments: [], failedSources: enabled.map((s) => s.name) });
      });
    return () => request.abort();
  }, [enabled, item, settings.enabled]);
  const comments = useMemo(() => resolveDanmakuSelection(data, selection), [data, selection]);
  const seek = useCallback((ms) => {
    pendingSeek.current = true;
    layer.current?.seek(ms);
  }, []);
  useEffect(() => {
    if (state.buffering) return;
    if (pendingSeek.current) {
      pendingSeek.current = false;
      layer.current?.completeSeek(state.position, state.position);
    } else layer.current?.syncPlaybackTime(state.position);
  }, [state.position, state.buffering, state.playing]);
  const margin = Math.max(
    state.fullScreen ? 0 : 32,
    state.width && state.height
      ? (viewport.height - (viewport.width * state.height) / state.width) / 2
      : 0,
  );
  const bounds = { width: viewport.width, height: Math.max(1, viewport.height - margin * 2) };
  return {
    seek,
    playback: {
      danmakuComments: comments.comments,
      danmakuEpisodeInfo: comments.episodeInfo,
      danmakuTracks: comments.tracks,
      danmakuFailedSources: comments.failedSources,
      danmakuSelection: selection,
      onDanmakuSelectionChange: setSelection,
    },
    load(result) {
      job.current?.abort();
      loadedFor.current = enabled;
      setData(result);
      setSelection('auto');
      setSettings((s) => ({ ...s, enabled: true }));
    },
    overlay:
      settings.enabled && comments.comments.length > 0 ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: margin, left: 0, ...bounds, overflow: 'hidden' }}
        >
          <DanmakuLayer
            viewport={bounds}
            {...settings}
            ref={layer}
            comments={comments.comments}
            playbackRate={state.rate}
            currentTime={currentTime}
            isSeeking={false}
            playbackState={state.playing && !state.buffering ? 'playing' : 'paused'}
          />
        </View>
      ) : null,
  };
}

// RNW doesn't implement the mobile stroke-text view. Keep NekoFin's scheduler,
// collision avoidance and trajectory, animating only the Windows glyph run.
export function Bullet({ width, data, fontSize, fontWeight, isPlaying, playbackRate }) {
  const scroll =
    data.mode === DANDAN_COMMENT_MODE.Scroll || data.mode === DANDAN_COMMENT_MODE.ScrollBottom;
  const from = Math.min(1, (data.startOffsetMs || 0) / data.durationMs);
  const progress = useRef(new Animated.Value(from)).current;
  const elapsed = useRef(from);
  useEffect(() => {
    if (!scroll || !isPlaying) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(1, ((1 - elapsed.current) * data.mediaDurationMs) / playbackRate),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start();
    return () =>
      progress.stopAnimation((value) => {
        elapsed.current = value;
      });
  }, [progress, scroll, data.mediaDurationMs, isPlaying, playbackRate]);
  const path = calculateDanmakuScrollTrajectory({
    mode: data.mode,
    progress: 0,
    textWidth: data.textWidth,
    width,
  });
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [path.left, path.endX],
  });
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: data.top,
        left: 0,
        width: scroll ? Math.max(width, data.textWidth) : width,
        transform: scroll ? [{ translateX }] : [],
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          fontFamily: 'Microsoft YaHei UI',
          fontSize,
          fontWeight,
          lineHeight: fontSize + 8,
          textAlign: scroll ? 'left' : 'center',
          color: data.colorHex,
          textShadowColor: '#000',
          textShadowRadius: 2,
          textShadowOffset: { width: 1, height: 1 },
        }}
      >
        {data.text}
      </Text>
    </Animated.View>
  );
}
