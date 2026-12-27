import { t as tr } from '@/lib/i18n';
import {
  cacheSizeLabel,
  estimatePrefetchedProgress,
  type PlaybackCacheInfo,
  type PlaybackCacheStats,
} from '@/lib/playbackCache';
import { formatTimeWorklet } from '@/lib/utils/duration';
import type { MediaInfo } from 'expo-mpv';

export type PlaybackMethod =
  | 'pending'
  | 'directPlay'
  | 'transcode'
  | 'audioTranscode'
  | 'remux'
  | 'videoCopy';
export type PlaybackSourceInfo = {
  method: PlaybackMethod;
  sourceBitrate?: number;
  sourceVideoBitrate?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceAspectRatio?: string;
  sourceFps?: number;
  sourceCodec?: string;
  bitrateLimit?: number;
};
export type PlaybackInfoBadge = {
  key: string;
  text: string;
  compactText?: string;
  accessibilityLabel: string;
  tone?: 'positive';
};
type Source = {
  TranscodingUrl?: string | null;
  Bitrate?: number | null;
  MediaStreams?:
    | {
        Type?: string | null;
        Codec?: string | null;
        BitRate?: number | null;
        Width?: number | null;
        Height?: number | null;
        AspectRatio?: string | null;
        AverageFrameRate?: number | null;
        RealFrameRate?: number | null;
      }[]
    | null;
};
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Prefer the display aspect for anamorphic video. Missing dimensions disable window fitting. */
export function playerWindowAspect(mode?: string, source?: PlaybackSourceInfo): number {
  if (mode === '16:9') return 16 / 9;
  if (mode === '4:3') return 4 / 3;
  const [w, h = 1] = (source?.sourceAspectRatio ?? '').split(':').map(Number);
  if (positive(w) && positive(h) && Number.isFinite(w / h)) return w / h;
  const { sourceWidth, sourceHeight } = source ?? {};
  return positive(sourceWidth) && positive(sourceHeight) ? sourceWidth / sourceHeight : 0;
}

export function derivePlaybackSourceInfo(
  url: string | null | undefined,
  source?: Source,
  bitrateLimit?: number,
): PlaybackSourceInfo {
  let method: PlaybackMethod = url && source ? 'directPlay' : 'pending';
  if (url && source?.TranscodingUrl) {
    try {
      const actual = new URL(url);
      const negotiated = new URL(source.TranscodingUrl, 'https://media.invalid');
      // Judge the route actually opened by mpv, not merely the presence of an available URL.
      const params = new Map(
        [...actual.searchParams].map(([key, value]) => [key.toLowerCase(), value.toLowerCase()]),
      );
      if (actual.pathname.endsWith(negotiated.pathname) && params.get('static') !== 'true') {
        method =
          params.get('videocodec') === 'copy'
            ? params.get('audiocodec') === 'copy'
              ? 'remux'
              : params.get('audiocodec')
                ? 'audioTranscode'
                : 'videoCopy'
            : 'transcode';
      }
    } catch {
      method = 'pending';
    }
  }
  const video = source?.MediaStreams?.find((stream) => stream.Type === 'Video');
  return {
    method,
    sourceBitrate: positive(source?.Bitrate) ? source.Bitrate : undefined,
    sourceVideoBitrate: positive(video?.BitRate) ? video.BitRate : undefined,
    sourceWidth: positive(video?.Width) ? video.Width : undefined,
    sourceHeight: positive(video?.Height) ? video.Height : undefined,
    sourceAspectRatio: video?.AspectRatio ?? undefined,
    sourceFps: positive(video?.AverageFrameRate)
      ? video.AverageFrameRate
      : positive(video?.RealFrameRate)
        ? video.RealFrameRate
        : undefined,
    sourceCodec: video?.Codec || undefined,
    bitrateLimit: positive(bitrateLimit) ? bitrateLimit : undefined,
  };
}

function codecLabel(codec?: string) {
  if (!codec) return undefined;
  const name = codec.toLowerCase();
  if (/\bhevc\b|\bh\.?265\b/.test(name)) return 'HEVC';
  if (/\bh\.?264\b|\bavc\b/.test(name)) return 'H.264';
  if (/\bav1\b/.test(name)) return 'AV1';
  if (/\bvp9\b/.test(name)) return 'VP9';
  return codec.split(/[\s(]/)[0].toUpperCase().slice(0, 20) || undefined;
}
function bitrateLabel(value: number) {
  return value >= 1_000_000
    ? `${(value / 1_000_000).toFixed(1)} Mbps`
    : `${Math.round(value / 1000)} Kbps`;
}

export function derivePlaybackInfoBadges(
  source: PlaybackSourceInfo,
  info?: Partial<MediaInfo> | null,
): PlaybackInfoBadge[] {
  const method = {
    pending: tr('player.loadingPlaybackInformation'),
    directPlay: tr('player.directPlay'),
    transcode: tr('player.serverTranscoding'),
    audioTranscode: tr('player.audioTranscoding'),
    remux: tr('player.serverRemuxing'),
    videoCopy: tr('player.videoPassthrough'),
  }[source.method];
  const badges: PlaybackInfoBadge[] = [
    {
      key: 'method',
      text: method,
      compactText:
        source.method === 'transcode'
          ? tr('player.transcoding')
          : source.method === 'audioTranscode'
            ? method
            : undefined,
      accessibilityLabel: tr('player.playbackMethod', { method: method }),
      tone: source.method === 'directPlay' ? 'positive' : undefined,
    },
  ];
  const activeDecoder = info?.hwdecCurrent?.trim();
  let decoder = tr('player.unknownDecoder');
  if (activeDecoder === 'no') decoder = tr('player.softwareDecoding');
  else if (activeDecoder) {
    const api = activeDecoder.replace(/-copy$/, '');
    const name =
      (
        {
          videotoolbox: 'VideoToolbox',
          mediacodec: 'MediaCodec',
          nvdec: 'NVDEC',
          vaapi: 'VAAPI',
          d3d11va: 'D3D11VA',
          dxva2: 'DXVA2',
        } as Record<string, string>
      )[api] ?? api;
    decoder = tr('player.hardwareDecoderDescription', {
      name: name,
      value: activeDecoder.endsWith('-copy') ? tr('player.decoderCopySuffix') : '',
    });
  }
  badges.push({
    key: 'decoder',
    text: decoder,
    compactText: activeDecoder === 'no' ? 'SW' : activeDecoder ? 'HW' : '—',
    accessibilityLabel: tr('player.localVideoDecoder', { decoder: decoder }),
  });
  // Metadata describes the original file. Never show it as the decoded resolution/bitrate of a transcode.
  const direct = source.method === 'directPlay';
  const hasNativeResolution = positive(info?.width) && positive(info?.height);
  const width = hasNativeResolution ? info.width : direct ? source.sourceWidth : undefined;
  const height = hasNativeResolution ? info.height : direct ? source.sourceHeight : undefined;
  if (positive(width) && positive(height))
    badges.push({
      key: 'resolution',
      text: `${width}×${height}`,
      compactText: width >= height ? `${height}p` : `${width}×${height}`,
      accessibilityLabel: tr('media.resolutionDimensions', { width: width, height: height }),
    });
  const codec = codecLabel(info?.videoCodec || (direct ? source.sourceCodec : undefined));
  const fps = positive(info?.fps) ? info.fps : direct ? source.sourceFps : undefined;
  const format = [codec, positive(fps) ? `${Number(fps.toFixed(2))} fps` : undefined]
    .filter(Boolean)
    .join(' · ');
  if (format)
    badges.push({
      key: 'format',
      text: format,
      compactText: codec,
      accessibilityLabel: tr('media.videoFormat', { format: format }),
    });
  // The compact overlay describes the original file, not a moving packet-rate estimate.
  const sourceBitrate = positive(source.sourceVideoBitrate)
    ? source.sourceVideoBitrate
    : source.sourceBitrate;
  badges.push({
    key: 'bitrate',
    text: positive(sourceBitrate)
      ? tr('media.sourceValue', { value: bitrateLabel(sourceBitrate) })
      : tr('media.sourceBitrateUnknown'),
    compactText: positive(sourceBitrate)
      ? bitrateLabel(sourceBitrate).replace(' Mbps', 'M').replace(' Kbps', 'K')
      : '—',
    accessibilityLabel: positive(sourceBitrate)
      ? tr('media.sourceBitrateWithPrefix', {
          value: positive(source.sourceVideoBitrate)
            ? tr('media.video')
            : tr('media.totalBitratePrefix'),
          value2: bitrateLabel(sourceBitrate),
        })
      : tr('media.sourceBitrateUnavailable'),
  });
  if (positive(info?.videoBitrate)) {
    const bitrate = info.videoBitrate + (positive(info.audioBitrate) ? info.audioBitrate : 0);
    badges.push({
      key: 'currentBitrate',
      text: tr('diagnostics.liveValue', { value: bitrateLabel(bitrate) }),
      accessibilityLabel: tr('media.estimatedBitrate', { value: bitrateLabel(bitrate) }),
    });
  }
  if (!direct && source.method !== 'pending' && positive(source.bitrateLimit)) {
    badges.push({
      key: 'bitrateLimit',
      text: tr('danmaku.limitValue', { value: bitrateLabel(source.bitrateLimit) }),
      accessibilityLabel: tr('player.requestedBitrateLimit', {
        value: bitrateLabel(source.bitrateLimit),
      }),
    });
  }
  const audio = codecLabel(info?.audioCodec);
  if (audio)
    badges.push({
      key: 'audio',
      text: audio,
      accessibilityLabel: tr('media.audioCodecDescription', { audio: audio }),
    });
  return badges;
}

function formatCacheBytes(bytes: number) {
  if (bytes > 0 && bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${Number((mb / 1024).toFixed(2))} GB` : `${Number(mb.toFixed(1))} MB`;
}

export function playbackCacheDetails(
  cache: PlaybackCacheInfo | undefined,
  stats: PlaybackCacheStats | null,
  buffered: number,
  durationMs: number,
): string[] {
  if (!cache) return [];
  const state = {
    disabled: tr('settings.disabled'),
    checking: tr('player.cacheChecking'),
    unsupported: tr('player.cacheUnsupported'),
    fallback: tr('player.cacheFallback'),
    active: !stats
      ? tr('settings.enabled')
      : stats.activeRequests > 0
        ? tr('player.cacheFetching')
        : tr('player.cacheReady'),
  }[cache.status];
  const lines = [tr('player.cacheStatus', { state })];
  if (cache.status !== 'active') return lines;
  const limit = cacheSizeLabel(cache.sizeMB);
  if (!stats) {
    lines.push(tr('player.cacheLimits', { connections: cache.connections, limit }));
    return lines;
  }
  lines.push(
    tr('player.cacheRequests', { active: stats.activeRequests, limit: cache.connections }),
    tr('player.cacheOccupancy', { used: formatCacheBytes(stats.cachedBytes), limit }),
  );
  const timeKnown = positive(durationMs) && positive(buffered) && buffered <= 1;
  if (timeKnown)
    lines.push(tr('player.mpvBufferedUntil', { time: formatTimeWorklet(buffered * durationMs) }));
  const end = estimatePrefetchedProgress(buffered, stats);
  const size = formatCacheBytes(stats.aheadBytes);
  lines.push(
    timeKnown && end > buffered
      ? tr('player.cachePrefetchedUntil', { size, time: formatTimeWorklet(end * durationMs) })
      : tr('player.cachePrefetched', { size }),
  );
  return lines;
}

/** Keep the overlay quiet; the complete values remain available in playback details. */
export function derivePlaybackInfoSummary(
  badges: PlaybackInfoBadge[],
  cache?: PlaybackCacheInfo,
): PlaybackInfoBadge[] {
  const summary = ['method', 'format', 'resolution', 'decoder', 'bitrate'].flatMap((key) => {
    const badge = badges.find((entry) => entry.key === key);
    if (!badge?.compactText) return [];
    return [
      {
        ...badge,
        text: badge.compactText,
        accessibilityLabel:
          key === 'format'
            ? tr('media.videoCodecDescription', { compactText: badge.compactText })
            : badge.accessibilityLabel,
      },
    ];
  });
  if (cache?.status === 'active') {
    summary.push({
      key: 'cache',
      text: tr('player.cacheCompact', { connections: cache.connections }),
      accessibilityLabel: tr('player.cacheLimits', {
        connections: cache.connections,
        limit: cacheSizeLabel(cache.sizeMB),
      }),
    });
  }
  return summary;
}
