import { describe, expect, it } from 'vitest';

import { trackTarget } from '../src/trackSelection';

const direct = {
  streams: [
    { Index: 0, Type: 'Video' },
    { Index: 1, Type: 'Audio' },
    { Index: 2, Type: 'Attachment' },
    { Index: 3, Type: 'Audio' },
    { Index: 4, Type: 'Subtitle', IsExternal: true },
    { Index: 5, Type: 'Subtitle' },
  ],
  audio: [],
  subtitles: [{ index: 4, url: 'https://media.test/sidecar' }],
  isTranscoding: false,
};
const tracks = [
  { id: 1, type: 'audio', isExternal: false },
  { id: 2, type: 'audio', isExternal: false },
  { id: 1, type: 'sub', isExternal: false },
];

describe('Windows player tracks', () => {
  it('resolves embedded tracks independently of server indices and attachments', () => {
    expect(trackTarget(direct, tracks, true, 3)).toEqual({ id: 2 });
    expect(trackTarget(direct, tracks, false, 5)).toEqual({ id: 1 });
    expect(trackTarget(direct, tracks, false, -1)).toEqual({ id: -1 });
    expect(trackTarget(direct, tracks, true, 9)).toBeUndefined();
  });

  it('loads a sidecar once and reuses its assigned mpv track', () => {
    expect(trackTarget(direct, tracks, false, 4)).toEqual({ url: direct.subtitles[0].url });
    const sidecar = { id: 6, type: 'sub', title: 'NekoFin-4', isExternal: true };
    expect(trackTarget(direct, [...tracks, sidecar], false, 4)).toEqual({ id: 6 });
  });

  it('renegotiates transcoded audio while preserving native IDs for local files', () => {
    expect(trackTarget({ ...direct, isTranscoding: true }, tracks, true, 3)).toEqual({
      renegotiate: true,
    });
    expect(trackTarget(null, tracks, true, 2)).toEqual({ id: 2 });
  });
});
