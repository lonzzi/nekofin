import { deriveMpvTracks, deriveTracks } from '@/components/player/playerDerived';
import { rememberSubtitlePreference } from '@/hooks/usePlaybackPreferences';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { player, prepareVideo } from './playback';
import { trackTarget } from './trackSelection';

// Keep the user's choices in server index space, even when switching from a
// multi-track container to a single-audio HLS variant and back again.
export function useMpvTracks({ id, session, video, setVideo, state, command, notify, seek }) {
  const [native, setNative] = useState(null);
  const choice = video?.choice ?? {};
  const [busy, setBusy] = useState(false);
  const loading = useRef(false);
  const initialized = useRef(null);
  const pending = useRef(new Set());
  const position = useRef(0);
  const alive = useRef(true);
  position.current = state.position;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const server = video?.detail ? video : null;
  const tracks = useMemo(
    () => (server ? deriveTracks(server.streams) : deriveMpvTracks(native ?? [])),
    [native, server],
  );

  const switchSource = async (next) => {
    if (!server || loading.current || !native) return;
    loading.current = true;
    setBusy(true);
    try {
      const source = await prepareVideo(session, server.detail.id, next, server.detail);
      if (!alive.current) return;
      const start = position.current;
      setNative(null);
      pending.current.clear();
      setVideo(source);
      seek(start);
      await player().open(id, source.url, start);
    } catch {
      if (alive.current) notify('切换播放源失败，请重试');
    } finally {
      loading.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const select = useCallback(
    (audio, index, initial = false) => {
      if (!native || index == null || (!initial && loading.current)) return;
      const target = trackTarget(server, native, audio, index);
      const kind = audio ? 'audio' : 'subtitle';
      if (!target) {
        if (!initial) notify(audio ? '找不到这条音轨' : '找不到这条字幕');
        return;
      }
      if (target.renegotiate) return;
      if (target.url) {
        const key = (audio ? 'audio' : 'sub') + ':NekoFin-' + index;
        if (pending.current.has(key)) return;
        pending.current.add(key);
        player().addTrack(id, audio, index, target.url);
      } else command(kind, target.id);
    },
    [native, server, command, id, notify],
  );

  useEffect(() => {
    if (!native || !video || initialized.current === video) return;
    initialized.current = video;
    select(true, video.choice?.audioStreamIndex, true);
    select(false, video.burnIn ? -1 : video.choice?.subtitleStreamIndex, true);
  }, [native, video, select]);

  useEffect(() => {
    if (!state.trackError) return;
    pending.current.clear();
    notify('音轨或字幕加载失败');
  }, [state.trackError, notify]);

  const receiveTracks = useCallback((items) => {
    setNative(items);
    for (const track of items)
      if (track.isExternal) pending.current.delete(track.type + ':' + track.title);
  }, []);
  function selected(audio) {
    const list = audio ? tracks.audio : tracks.subtitle;
    if (!audio && video?.burnIn) return list.find((t) => t.index === choice.subtitleStreamIndex);
    const current = audio ? state.aid : state.sid;
    return list.find((t) => {
      const target = trackTarget(server, native ?? [], audio, t.index);
      return target?.renegotiate
        ? t.index === video.choice.audioStreamIndex
        : target?.id === current;
    });
  }
  const selectedTracks = { audio: selected(true), subtitle: selected(false) };
  const activeChoice = {
    ...choice,
    audioStreamIndex: selectedTracks.audio?.index ?? choice.audioStreamIndex,
    subtitleStreamIndex:
      selectedTracks.subtitle?.index ?? (state.sid === -1 ? -1 : choice.subtitleStreamIndex),
  };
  return {
    receiveTracks,
    busy,
    playback: {
      tracks,
      selectedTracks,
      mediaSources: server?.mediaSources ?? [],
      selectedMediaSourceId: choice.mediaSourceId,
      onMediaSourceChange: (mediaSourceId) => {
        if (mediaSourceId !== choice.mediaSourceId)
          void switchSource({ mediaSourceId, quality: choice.quality });
      },
      quality: choice.quality ?? 'auto',
      onQualityChange: (quality) => {
        if (quality !== (choice.quality ?? 'auto')) void switchSource({ ...activeChoice, quality });
      },
      onAudioTrackChange: (index) => {
        if (index === selectedTracks.audio?.index) return;
        if (server?.isTranscoding && !server.audio.some((t) => t.index === index)) {
          void switchSource({ ...activeChoice, audioStreamIndex: index });
        } else select(true, index);
      },
      onSubtitleTrackChange: (index) => {
        const selectedSource = server?.mediaSources.find((s) => s.id === choice.mediaSourceId);
        if (selectedSource)
          rememberSubtitlePreference(
            { server: session.server, item: server.detail },
            selectedSource,
            index,
          );
        if (server?.burnIn) void switchSource({ ...activeChoice, subtitleStreamIndex: index });
        else select(false, index);
      },
    },
  };
}
