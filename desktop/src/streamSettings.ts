import { applyPlaybackQuality, type PlaybackQuality } from '../../services/media/playbackQuality';

interface Preferences {
  getBoolean(key: string): boolean | undefined;
  getNumber(key: string): number | undefined;
  getString(key: string): string | undefined;
}

// Manual quality applies to the current playback only. In Auto, an inactive
// bitrate picker must not cap direct play or cause a subtitle transcode.
export function streamSettings(quality?: PlaybackQuality, storage?: Preferences) {
  const { enableTranscoding, maxBitrate } = applyPlaybackQuality(quality, {
    enableTranscoding: storage?.getBoolean('enableTranscoding') ?? false,
    maxBitrate: storage?.getNumber('maxBitrate') ?? 20_000_000,
  });
  return {
    enableTranscoding,
    maxBitrate: enableTranscoding ? maxBitrate : 999_999_999,
    codec: storage?.getString('selectedCodec') ?? 'h264',
    subtitleBurnIn: enableTranscoding && !!storage?.getBoolean('enableSubtitleBurnIn'),
  };
}
