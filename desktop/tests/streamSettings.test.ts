import { describe, expect, it } from 'vitest';

import { streamSettings } from '../src/streamSettings';

const preferences = (enabled: boolean) => ({
  getBoolean: (key: string) =>
    key === 'enableTranscoding' ? enabled : key === 'enableSubtitleBurnIn',
  getString: (key: string) => (key === 'selectedCodec' ? 'h265' : undefined),
  getNumber: (key: string) => (key === 'maxBitrate' ? 15_000_000 : undefined),
});

describe('Windows playback defaults', () => {
  it('does not limit direct play or burn in subtitles when custom transcoding is off', () => {
    expect(streamSettings('auto', preferences(false))).toMatchObject({
      enableTranscoding: false,
      maxBitrate: 999_999_999,
      subtitleBurnIn: false,
    });
  });

  it('applies the configured codec, bitrate and subtitle setting to automatic quality', () => {
    expect(streamSettings(undefined, preferences(true))).toEqual({
      enableTranscoding: true,
      codec: 'h265',
      maxBitrate: 15_000_000,
      subtitleBurnIn: true,
    });
  });

  it('keeps an explicit quality change local to the player', () => {
    const stored = preferences(true);
    expect(streamSettings('2000000', stored).maxBitrate).toBe(2_000_000);
    expect(streamSettings('auto', stored).maxBitrate).toBe(15_000_000);
    expect(streamSettings('4000000')).toEqual({
      enableTranscoding: true,
      codec: 'h264',
      maxBitrate: 4_000_000,
      subtitleBurnIn: false,
    });
  });
});
