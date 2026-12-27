import { derivePlaybackSourceInfo } from '@/components/player/playbackInfo';
import { readPlaybackPreferences } from '@/hooks/usePlaybackPreferences';
import { deriveExternalAudio, deriveExternalSubtitles } from '@/services/media/externalTracks';
import { mapMediaSource, type RawMediaSource } from '@/services/media/mappers';
import {
  resolvePlaybackSelection,
  type PlaybackSelection,
} from '@/services/media/playbackSelection';
import type { MediaItem } from '@/services/media/types';
import { TurboModuleRegistry, type TurboModule } from 'react-native';

import { browse, negotiateStream, type Session } from './media';
import { storage } from './PlayerSettings';
import { streamSettings } from './streamSettings';

interface Player extends TurboModule {
  readSetting(key: string): string;
  saveSetting(key: string, value: string): void;
  pick(): Promise<string>;
  open(id: number, url: string, startMs: number): Promise<void>;
  addTrack(id: number, audio: boolean, index: number, url: string): void;
  control(id: number, command: string, value: number): void;
}

export const player = () => TurboModuleRegistry.getEnforcing<Player>('NekofinPlayer');

interface TestServer extends TurboModule {
  take(): Promise<{
    verifyPackage?: boolean;
    address?: string;
    username: string;
    password: string;
    probe: boolean;
    preview: boolean;
    previewItem?: string;
    screens: boolean;
  }>;
  report(step: number): void;
}
export const testServer = TurboModuleRegistry.get<TestServer>('NekofinTestServer');

export async function testItem(session: Session) {
  const items = await browse(session, '最新入库', '');
  const item = items.find((entry) => entry.type === 'Movie' || entry.type === 'Episode');
  if (!item?.id) throw new Error('No playable items');
  return item.id;
}

export async function prepareVideo(
  session: Session,
  itemId: string,
  options: PlaybackSelection = {},
  previous?: MediaItem,
) {
  const { adapter, userId } = session;
  const detail = previous ?? (await adapter.getItemDetail({ userId, itemId }));
  const defaults = readPlaybackPreferences({ server: session.server, item: detail });
  const raw = detail.raw as { MediaSources?: RawMediaSource[] };
  const sources = (raw?.MediaSources ?? []).map(mapMediaSource);
  const requested = sources.length ? resolvePlaybackSelection(sources, options, defaults) : options;
  const { url, sessionId, mediaSource, bitrateLimit, subtitleBurnIn } = await negotiateStream(
    session,
    detail,
    requested,
    streamSettings(requested.quality, storage),
  );
  if (!mediaSource) throw new Error('No media source');
  const source = derivePlaybackSourceInfo(url, mediaSource, bitrateLimit);
  const isTranscoding = source.method !== 'directPlay';
  const current = mapMediaSource(mediaSource);
  const choice = resolvePlaybackSelection(
    [current],
    { ...requested, mediaSourceId: current.id },
    defaults,
  );
  const streams = mediaSource.MediaStreams ?? [];
  const api = adapter.getApi()!;
  const context = { itemId, mediaSourceId: current.id, accessToken: api.accessToken };
  // HLS carries the negotiated audio track. The server can expose the original
  // subtitle tracks via its subtitle endpoint even when the manifest omits them.
  const subtitles = deriveExternalSubtitles(
    streams.map((s) =>
      isTranscoding && s.Type === 'Subtitle' ? { ...s, DeliveryMethod: 'External' } : s,
    ),
    api.basePath,
    context,
  );
  const audio = deriveExternalAudio(streams, api.basePath, context);
  testServer?.report(3);
  return {
    url,
    sessionId,
    title: detail.name,
    detail,
    source,
    mediaSources: sources.length ? sources : [current],
    streams,
    audio,
    subtitles,
    choice,
    isTranscoding,
    burnIn: isTranscoding && subtitleBurnIn,
    startMs: (detail.userData?.playbackPositionTicks ?? 0) / 10000,
  };
}

export async function episodesFor(session: Session, detail?: MediaItem) {
  if (detail?.type !== 'Episode' || !detail.seasonId) return [];
  const { items } = await session.adapter.getEpisodesBySeason({
    userId: session.userId,
    seasonId: detail.seasonId,
  });
  return items;
}
