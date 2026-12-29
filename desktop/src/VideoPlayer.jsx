import Player from '@/app/player/index';
import { PlayerContext } from '@/components/player/PlayerContext';
import { ContentDimensionsProvider } from '@/hooks/useContentDimensions';
import { usePlaybackSync } from '@/hooks/usePlaybackSync';
import { usePlayerSeekSettings } from '@/hooks/usePlayerSeekSettings';
import { t } from '@/lib/i18n';
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  DeviceEventEmitter,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as NativeComponentRegistry from 'react-native/Libraries/NativeComponent/NativeComponentRegistry';

import { useDanmaku } from './Danmaku';
import { episodesFor, player, prepareVideo, testServer } from './playback';
import { useSharedValue } from './PlayerBindings';
import { handlePlayerKey } from './playerKeys';
import { usePlayerMenu } from './PlayerMenu';
import { Desktop, useDesktop } from './runtime';
import { useMpvTracks } from './useMpvTracks';
import { useEpisodeEnd, useSegmentSkipping } from './usePlaybackDefaults';

const Video = NativeComponentRegistry.get('NekofinVideo', () => ({
  uiViewClassName: 'NekofinVideo',
  validAttributes: {},
}));
let sequence = 0;
const initial = { playing: false, buffering: true, duration: 0, position: 0, rate: 1, volume: 1 };

function useFade(visible) {
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: 200,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, opacity]);
  return { value: opacity };
}

// The shared hook handles throttling, stop reporting and invalidating resume
// rows. Keep the last decoded position while mpv is buffering or replacing a file.
function PlaybackProgress({ server, video, state }) {
  const position = useSharedValue(state.position);
  const wasPlaying = useRef(null);
  const { syncPlaybackStart, syncPlaybackProgress } = usePlaybackSync({
    currentServer: server,
    itemDetail: video.detail,
    currentTime: position,
    playSessionId: video.sessionId,
    mediaSourceId: video.choice.mediaSourceId,
  });
  useEffect(() => {
    if (state.buffering) return;
    const first = wasPlaying.current === null;
    const changed = wasPlaying.current !== state.playing;
    const moved = position.value !== state.position;
    position.value = state.position;
    wasPlaying.current = state.playing;
    if (first) syncPlaybackStart(state.position);
    else if (changed || moved)
      syncPlaybackProgress(state.position, !state.playing, { force: changed });
  }, [position, state, syncPlaybackProgress, syncPlaybackStart]);
  return null;
}

export function VideoPlayer({ request, session, close, changeEpisode }) {
  const desktop = useDesktop();
  const [id] = useState(() => ++sequence);
  const root = useRef(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [mounted, setMounted] = useState(false);
  const [video, setVideo] = useState(null);
  const [state, setState] = useState(initial);
  const [episodes, setEpisodes] = useState([]);
  const [menu, setMenu] = useState(null);
  const [panel, setPanel] = useState(null);
  const [notice, notify] = useState('');
  const [aspectRatio, setAspect] = useState('fit');
  const [decodingMode, setDecoding] = useState('auto');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(''), 3800);
    return () => clearTimeout(timer);
  }, [notice]);
  const [failed, setFailed] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [, refreshProgress] = useReducer((value) => value + 1, 0);
  const timeout = useRef(null);
  const currentTime = useSharedValue(0),
    seekPreviewTime = useSharedValue(0),
    seekPreviewStartTime = useSharedValue(0);
  const isGestureSeekingActive = useSharedValue(false);
  currentTime.value = state.position;
  const dm = useDanmaku(video?.detail, currentTime, state, viewport, request.sampleComments);
  const { backwardSeconds, forwardSeconds } = usePlayerSeekSettings();
  const { seek } = dm;
  const manualSeek = useRef(null);
  const command = useCallback(
    (action, value = 0, automatic = false) => {
      if (action === 'seek') {
        if (!automatic) manualSeek.current?.(value);
        seek(value);
      }
      player().control(id, action, value);
    },
    [id, seek],
  );
  manualSeek.current = useSegmentSkipping(session, video?.detail, state, command);
  const replaceVideo = useCallback((next) => {
    setState(initial);
    setVideo(next);
  }, []);
  const mpv = useMpvTracks({
    id,
    session,
    video,
    setVideo: replaceVideo,
    state,
    command,
    notify,
    seek,
  });
  const { receiveTracks } = mpv;
  const dismissMenu = useCallback(() => {
    setMenu(null);
    root.current?.focus();
  }, []);
  usePlayerMenu(menu, dismissMenu, notify);
  const dismiss = () => {
    setPanel(null);
    root.current?.focus();
  };
  const panels = {
    active: panel,
    title: { episodes: '选集', danmaku: '弹幕设置', danmakuSearch: '查找弹幕' }[panel?.key],
    onEpisodeSelect: (itemId) => {
      dismiss();
      if (itemId !== request.itemId) changeEpisode(itemId);
    },
    onDismiss: dismiss,
    onSearch: () => setPanel({ key: 'danmakuSearch', back: true }),
    canGoBack: panel?.back,
    onBack: () => setPanel({ key: 'danmaku' }),
    onCommentsLoaded: dm.load,
  };
  const episodeEnd = useEpisodeEnd(request, episodes, changeEpisode, close);
  const clearControlsTimeout = useCallback(() => clearTimeout(timeout.current), []);
  const hideControlsWithDelay = useCallback(() => {
    clearControlsTimeout();
    if (!isDragging && state.playing && !menu && !panel)
      timeout.current = setTimeout(() => setShowControls(false), 3500);
  }, [clearControlsTimeout, isDragging, state.playing, menu, panel]);
  useEffect(() => {
    hideControlsWithDelay();
    return clearControlsTimeout;
  }, [hideControlsWithDelay, clearControlsTimeout]);
  const reveal = () => {
    if (!showControls) setShowControls(true);
    hideControlsWithDelay();
  };
  const toggleControlsVisibility = () => {
    setShowControls((visible) => !visible);
    hideControlsWithDelay();
  };
  const fadeAnim = useFade(showControls);

  useEffect(() => {
    if (!mounted) return;
    let alive = true;
    root.current?.focus();
    const deadline = setTimeout(fail, 30000);
    function fail() {
      if (!alive) return;
      alive = false;
      clearTimeout(deadline);
      command('close');
      testServer?.report(0);
      setFailed(true);
    }
    const listener = DeviceEventEmitter.addListener('nekofinPlayback', (event) => {
      if (!alive || event.id !== id) return;
      if (event.tracks) return receiveTracks(event.tracks);
      if (event.error) return fail();
      if (event.ended) {
        if (request.probe) return fail();
        episodeEnd.current();
        return;
      }
      if (event.frames > 0) clearTimeout(deadline);
      setState(event);
      if (
        request.probe &&
        event.position > 2000 &&
        event.frames > 1 &&
        event.width &&
        event.height
      ) {
        alive = false;
        testServer?.report(4);
        close();
      }
    });
    async function start() {
      const source = request.itemId
        ? await prepareVideo(session, request.itemId, request.selection)
        : { title: request.title, url: '', startMs: 0 };
      if (!alive) return;
      setVideo(source);
      if (source.detail?.type === 'Episode') {
        episodesFor(session, source.detail)
          .then((items) => {
            if (alive) setEpisodes(items);
          })
          .catch(() => {});
      }
      await player().open(id, source.url, request.probe || request.preview ? 0 : source.startMs);
    }
    start().catch(fail);
    return () => {
      alive = false;
      clearTimeout(deadline);
      listener.remove();
      command('close');
    };
  }, [mounted, request, session, id, command, receiveTracks, close, episodeEnd]);

  const bufferedProgress = useSharedValue(0);
  bufferedProgress.value = state.duration
    ? Math.min(1, Math.max(0, (state.bufferedProgress ?? 0) / state.duration))
    : 0;
  const info = useRef(null);
  info.current =
    state.width && state.height
      ? {
          width: state.width,
          height: state.height,
          videoCodec: state.videoCodec,
          audioCodec: state.audioCodec,
          videoBitrate: state.videoBitrate,
          audioBitrate: state.audioBitrate,
        }
      : null;
  const readPlaybackMediaInfo = useCallback(async () => info.current, []);
  const index = episodes.findIndex((item) => item.id === request.itemId);
  const onPlayPause = () => {
    command(state.playing ? 'pause' : 'play');
    reveal();
  };
  const fullScreen = {
    active: !!state.fullScreen,
    label: t(state.fullScreen ? 'player.exitFullScreen' : 'player.enterFullScreen'),
    onToggle: () => {
      command('fullscreen', state.fullScreen ? 0 : 1);
      reveal();
    },
  };
  const onSeek = (position) => command('seek', state.duration * Math.min(1, Math.max(0, position)));
  const heldKeys = useRef(new Set());
  const onKey = (event, down) => {
    const action = handlePlayerKey(event, down, heldKeys.current, !!(menu || panel));
    switch (action) {
      case 'escape':
        if (menu) dismissMenu();
        else if (panel) dismiss();
        else if (state.fullScreen) command('fullscreen', 0);
        else close();
        return;
      case 'togglePause':
        return onPlayPause();
      case 'fullscreen':
        return fullScreen.onToggle();
      case 'mute':
        command('mute', state.muted ? 0 : 1);
        break;
      case 'louder':
      case 'quieter':
        command('volume', state.volume + (action === 'louder' ? 0.05 : -0.05));
        break;
      case 'forward':
      case 'back':
        command(
          'seek',
          state.position + (action === 'forward' ? forwardSeconds : -backwardSeconds) * 1000,
        );
        break;
      default:
        return;
    }
    reveal();
  };
  const playback = {
    ...state,
    command,
    currentTime,
    currentItem: video?.detail,
    title: video?.title,
    playbackSourceInfo: video?.source,
    readPlaybackMediaInfo,
    isMovie: video?.detail?.type !== 'Episode',
    isPlaying: state.playing,
    isLoading: state.buffering,
    onSeek,
    onPlayPause,
    episodes,
    bufferedProgress,
    ...mpv.playback,
    ...dm.playback,
    aspectRatio,
    onAspectRatioChange: (ratio) => {
      setAspect(ratio);
      command('aspect', ['fit', 'fill', '16:9', '4:3'].indexOf(ratio));
    },
    decodingMode,
    onDecodingModeChange: (mode) => {
      setDecoding(mode);
      command('decode', ['auto', 'hardware', 'software'].indexOf(mode));
    },
    onRateChange: (speed) => command('rate', speed),
    onEpisodeSelect: changeEpisode,
    hasPreviousEpisode: index > 0,
    hasNextEpisode: index >= 0 && index + 1 < episodes.length,
    onPreviousEpisode: () => changeEpisode(episodes[index - 1].id),
    onNextEpisode: () => changeEpisode(episodes[index + 1].id),
  };
  const controls = {
    showControls,
    fullScreen,
    overlaysVisible: true,
    fadeAnim,
    clearControlsTimeout,
    hideControlsWithDelay,
    isPanelOpen: !!panel,
    openPanel: setPanel,
    isDragging,
    setIsDragging,
    isGestureSeekingActive,
    seekPreviewTime,
    seekPreviewStartTime,
    isLocked: false,
    isInteractionLocked: () => false,
    toggleControlsVisibility,
  };
  const context = {
    ...desktop,
    viewport,
    showPlayerMenu: setMenu,
    playerAdapter: session?.adapter,
    refreshProgress,
    playerInsets: { left: 0, right: 0, bottom: 0, top: state.fullScreen ? 0 : 32 },
    media: {
      ...desktop.media,
      currentServer: session?.server,
      currentApi: session?.adapter.getApi(),
    },
  };
  return (
    <Desktop.Provider value={context}>
      <View
        ref={root}
        focusable
        enableFocusRing={false}
        style={styles.root}
        onKeyDownCapture={(event) => onKey(event, true)}
        onKeyUpCapture={(event) => onKey(event, false)}
        onBlur={() => heldKeys.current.clear()}
        onPointerMove={reveal}
      >
        <Video
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          onLayout={({ nativeEvent: { layout } }) => {
            setViewport({ width: layout.width, height: layout.height });
            setMounted(true);
          }}
        />
        {failed ? (
          <Pressable accessibilityRole="button" style={styles.message} onPress={close}>
            <Text style={styles.errorText}>视频无法播放，点击返回</Text>
          </Pressable>
        ) : (
          <>
            {!!video?.sessionId && state.frames > 0 && !request.probe && !request.preview && (
              <PlaybackProgress
                key={video.sessionId}
                server={session.server}
                video={video}
                state={state}
              />
            )}
            {dm.overlay}
            {(state.buffering || mpv.busy) && (
              <ActivityIndicator
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
                color="#fff"
                size="large"
              />
            )}
            <PlayerContext.Provider
              value={{
                playback,
                controls,
                panels,
                lifecycle: {
                  entryVisible: true,
                  isExiting: false,
                  exitPreparation: null,
                  window: { close, selectEpisode: changeEpisode },
                },
              }}
            >
              <ContentDimensionsProvider>
                <Player />
              </ContentDimensionsProvider>
              {!!notice && (
                <View pointerEvents="none" style={styles.notice}>
                  <Text style={styles.errorText}>{notice}</Text>
                </View>
              )}
            </PlayerContext.Provider>
          </>
        )}
      </View>
    </Desktop.Provider>
  );
}
const styles = StyleSheet.create({
  notice: {
    position: 'absolute',
    top: '20%',
    alignSelf: 'center',
    zIndex: 99,
    backgroundColor: '#1d1f24ed',
    padding: 14,
    borderRadius: 14,
  },
  root: { ...StyleSheet.absoluteFill, backgroundColor: '#000', zIndex: 40 },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errorText: { color: 'white', fontSize: 16 },
});
