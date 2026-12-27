import {
  automaticSegmentSeekTarget,
  createPlayerSegmentSkip,
} from '@/components/player/playerSegmentSkip';
import { isAnimeEpisode, resolveMediaSegments } from '@/services/media/segments';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMMKVBoolean } from 'react-native-mmkv';

import { storage } from './PlayerSettings';

export function useSegmentSkipping(session, detail, state, command) {
  const [intro = false] = useMMKVBoolean('playback.autoSkipIntro', storage);
  const [outro = false] = useMMKVBoolean('playback.autoSkipOutro', storage);
  const [infer = true] = useMMKVBoolean('playback.inferAnimeSegments', storage);
  const [markers, setMarkers] = useState(null);
  const enabled = intro || outro;
  const [skip] = useState(createPlayerSegmentSkip);
  useEffect(() => {
    if (!enabled || !detail || !session) return;
    let active = true;
    const { adapter, userId } = session;
    const series =
      infer && detail.seriesId && !isAnimeEpisode(detail, null)
        ? adapter.getItemDetail({ userId, itemId: detail.seriesId }).catch(() => null)
        : null;
    Promise.all([adapter.getMediaSegments({ itemId: detail.id }).catch(() => []), series]).then(
      ([segments, parent]) => {
        if (active) setMarkers({ segments, anime: isAnimeEpisode(detail, parent) });
      },
    );
    return () => {
      active = false;
    };
  }, [detail, session, enabled, infer]);
  const ranges = useMemo(
    () =>
      markers
        ? resolveMediaSegments(detail?.chapters ?? [], markers.segments, state.duration, {
            inferAnimeChapters: infer && markers.anime,
          })
        : [],
    [markers, detail, state.duration, infer],
  );
  useEffect(() => {
    if (!enabled || !state.playing || state.buffering || !state.canSeek) return;
    const segment = skip.claim(ranges, state.position, { intro, outro });
    if (!segment) return;
    const target = automaticSegmentSeekTarget(segment, state.duration);
    if (target > state.position + 250) command('seek', target, true);
    skip.confirm(segment);
  }, [ranges, enabled, intro, outro, state, skip, command]);
  return (time) => {
    if (enabled) skip.handleManualSeek(ranges, time);
  };
}

export function useEpisodeEnd(request, episodes, changeEpisode, close) {
  const [autoPlayNext = true] = useMMKVBoolean('playback.autoPlayNext', storage);
  const end = useRef(close);
  end.current = () => {
    const index = episodes.findIndex((item) => item.id === request.itemId);
    const next = index >= 0 ? episodes[index + 1] : null;
    if (autoPlayNext && next?.id && !request.preview) changeEpisode(next.id);
    else close();
  };
  return end;
}
