import { DanmakuLayer } from '@/components/player/DanmakuLayer';
import { calculateDanmakuScrollTrajectory } from '@/components/player/danmakuLayout';
import { useDanmakuSettings } from '@/lib/contexts/DanmakuSettingsContext';
import { useDanmakuSources } from '@/lib/contexts/DanmakuSourcesContext';
import { DANDAN_COMMENT_MODE } from '@/services/dandanplay';
import { getDanmakuByItem, resolveDanmakuSelection } from '@/services/danmaku';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';

import { reportedMediaTime, scrollTiming } from './danmakuTiming';

export function useDanmaku(item, currentTime, state, viewport, initialData) {
  const { settings, setSettings } = useDanmakuSettings();
  const { sources, sourceSettings } = useDanmakuSources();
  const layer = useRef(null);
  const [data, setData] = useState(initialData);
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
    const time = reportedMediaTime(state.position, state.sampledAt, state.playing, state.rate);
    if (pendingSeek.current) {
      pendingSeek.current = false;
      layer.current?.completeSeek(time, time);
    } else layer.current?.syncPlaybackTime(time);
  }, [state.position, state.sampledAt, state.buffering, state.playing, state.rate]);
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
            compensateLateStart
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

// Fabric on Windows has no stroke-text view. Composite the outline and fill
// together so a bullet still uses just one native transform animation.
const outlineOffsets = [
  { left: -1, top: 0 },
  { left: 1, top: 0 },
  { left: 0, top: -1 },
  { left: 0, top: 1 },
];

export function Bullet({ width, data, fontSize, fontWeight, outline, isPlaying, playbackRate }) {
  const scroll =
    data.mode === DANDAN_COMMENT_MODE.Scroll || data.mode === DANDAN_COMMENT_MODE.ScrollBottom;
  const { startX, endX } = calculateDanmakuScrollTrajectory({
    mode: data.mode,
    progress: 0,
    textWidth: data.textWidth,
    width,
  });
  const translateX = useRef(new Animated.Value(startX)).current;
  const elapsed = useRef(null);
  useLayoutEffect(() => {
    if (!scroll) return;
    const now = performance.now();
    if (elapsed.current == null) {
      const mountDelay = Math.max(0, now - (data.createdAt ?? now));
      elapsed.current =
        ((data.startOffsetMs + mountDelay) * data.mediaDurationMs) / data.durationMs;
    }
    const { progress, remainingMs } = scrollTiming(
      data.mediaDurationMs,
      elapsed.current,
      playbackRate,
    );
    translateX.setValue(startX + (endX - startX) * progress);
    if (!isPlaying || remainingMs <= 0) return;
    const animation = Animated.timing(translateX, {
      toValue: endX,
      duration: Math.max(1, remainingMs),
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      elapsed.current += (performance.now() - now) * playbackRate;
      animation.stop();
    };
  }, [
    scroll,
    data.createdAt,
    data.durationMs,
    data.mediaDurationMs,
    data.startOffsetMs,
    startX,
    endX,
    translateX,
    isPlaying,
    playbackRate,
  ]);
  const style = {
    fontFamily: 'Microsoft YaHei UI',
    fontSize,
    fontWeight,
    lineHeight: fontSize + 8,
    textAlign: scroll ? 'left' : 'center',
    width: '100%',
  };
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: data.top,
        left: 0,
        width: scroll ? Math.ceil(data.textWidth + fontSize * 2) : width,
        transform: scroll ? [{ translateX }] : [],
      }}
    >
      {outline &&
        outlineOffsets.map((offset, index) => (
          <Text
            key={index}
            accessible={false}
            numberOfLines={1}
            style={[style, { position: 'absolute', color: '#000' }, offset]}
          >
            {data.text}
          </Text>
        ))}
      <Text numberOfLines={1} style={[style, { color: data.colorHex }]}>
        {data.text}
      </Text>
    </Animated.View>
  );
}
