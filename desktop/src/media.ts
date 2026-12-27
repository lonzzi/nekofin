import { createMediaServerStorageId } from '../../lib/mediaServerStore';
import { generateDeviceProfile } from '../../lib/profiles/native';
import { buildConnectionAddress } from '../../lib/serverConnection';
import { createMediaAdapterWithApi, createMediaApiFromServerInfo } from '../../services/media';
import { EmbyAdapter } from '../../services/media/emby/embyAdapter';
import { JellyfinAdapter } from '../../services/media/jellyfin/jellyfinAdapter';
import type { PlaybackSelection } from '../../services/media/playbackSelection';
import type {
  MediaAdapter,
  MediaItem,
  MediaServerInfo,
  MediaServerType,
} from '../../services/media/types';
import { getDeviceId } from './platform';
import { streamSettings } from './streamSettings';

export type Session = {
  server: MediaServerInfo;
  name: string;
  username: string;
  userId: string;
  type: MediaServerType;
  adapter: MediaAdapter;
};

export async function connect(
  type: MediaServerType,
  host: string,
  username: string,
  password: string,
): Promise<Session> {
  const address = buildConnectionAddress(host.trim().replace(/\/web\/index\.html(?:#.*)?$/i, ''));
  if (!username.trim()) throw new Error('请输入用户名');
  const login = type === 'emby' ? new EmbyAdapter() : new JellyfinAdapter();
  let server: MediaServerInfo | undefined;
  await login.authenticateAndSaveServer({
    address,
    username: username.trim(),
    password,
    async addServer(info) {
      server = {
        ...info,
        id: createMediaServerStorageId(info.address, info.userId),
        createdAt: Date.now(),
      };
    },
  });
  if (!server) throw new Error('服务器未返回有效的登录信息');
  return openSession(server);
}

export function openSession(server: MediaServerInfo): Session {
  const api = createMediaApiFromServerInfo(server, false);
  const type = server.type;
  return {
    server,
    name: server.name,
    username: server.username,
    userId: server.userId,
    type,
    adapter: createMediaAdapterWithApi(type, api),
  };
}

export type Section = '最新入库' | '继续观看' | '我的收藏';

export async function browse(
  { adapter, userId }: Session,
  section: Section,
  search: string,
  folder?: MediaItem,
) {
  const params = { userId, limit: 80 };
  if (folder?.type === 'Series') {
    return (await adapter.getSeasonsBySeries({ userId, seriesId: folder.id })).items;
  }
  if (folder?.type === 'Season') {
    return (await adapter.getEpisodesBySeason({ userId, seasonId: folder.id })).items;
  }
  if (search)
    return adapter.searchItems({
      ...params,
      searchTerm: search,
      includeItemTypes: ['Movie', 'Series', 'Episode'],
    });
  if (section === '继续观看') return (await adapter.getResumeItems(params)).items;
  if (section === '我的收藏') return (await adapter.getFavoriteItems(params)).items;
  return (
    await adapter.getLatestItems({
      ...params,
      includeItemTypes: ['Movie', 'Series', 'Episode'],
    })
  ).items;
}

export function poster(adapter: MediaAdapter, item: MediaItem) {
  const image = adapter.getImageInfo({
    item,
    opts: { width: 420, preferParentPoster: item.type === 'Episode' },
  });
  if (!image.url) return;
  // Windows Imaging Component includes JPEG support without optional WebP extensions.
  const url = new URL(image.url);
  url.searchParams.set('format', 'Jpg');
  return url.toString();
}

export async function negotiateStream(
  { adapter, userId }: Session,
  item: MediaItem,
  options: PlaybackSelection = {},
  settings = streamSettings(options.quality),
) {
  const { maxBitrate, enableTranscoding, codec, subtitleBurnIn } = settings;
  const info = await adapter.getStreamInfo({
    item,
    userId,
    startTimeTicks: 0,
    deviceId: getDeviceId(),
    maxStreamingBitrate: maxBitrate,
    mediaSourceId: options.mediaSourceId,
    audioStreamIndex: options.audioStreamIndex,
    subtitleStreamIndex: subtitleBurnIn ? options.subtitleStreamIndex : -1,
    alwaysBurnInSubtitleWhenTranscoding: subtitleBurnIn,
    deviceProfile: generateDeviceProfile({
      transcode: enableTranscoding,
      maxBitrate,
      codec,
      subtitleBurnIn,
    }),
  });
  const base = adapter.getApi()?.basePath;
  if (!info?.url || !base || new URL(info.url).origin !== new URL(base).origin) {
    throw new Error('服务器未返回可播放的视频');
  }
  return {
    url: info.url,
    sessionId: info.sessionId,
    subtitleBurnIn,
    mediaSource: info.mediaSource,
    bitrateLimit: enableTranscoding ? maxBitrate : undefined,
  };
}

export async function stream(session: Session, item: MediaItem) {
  return (await negotiateStream(session, item)).url;
}
