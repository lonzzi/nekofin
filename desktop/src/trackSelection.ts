import type { RawMediaStream } from '@/services/media/mappers';

type MpvTrack = { id: number; type: string; isExternal: boolean; title?: string };
type TrackSource = {
  streams: RawMediaStream[];
  isTranscoding: boolean;
  audio: { index: number; url: string }[];
  subtitles: { index: number; url: string }[];
};

// A server stream index includes video and attachments. mpv numbers each kind
// independently from 1 and assigns IDs to sidecars only after they load.
export function trackTarget(
  source: TrackSource | null,
  tracks: MpvTrack[],
  audio: boolean,
  index: number,
) {
  if (index === -1 && !audio) return { id: -1 };
  if (!source) return { id: index };
  const type = audio ? 'Audio' : 'Subtitle';
  const matches = tracks.filter((t) => t.type === (audio ? 'audio' : 'sub'));
  const existing = matches.find((t) => t.isExternal && t.title === 'NekoFin-' + index);
  if (existing) return { id: existing.id };
  const sidecar = (audio ? source.audio : source.subtitles).find((t) => t.index === index);
  if (sidecar) return { url: sidecar.url };
  if (source.isTranscoding && audio) return { renegotiate: true };
  const ordinal = source.streams
    .filter((t) => t.Type === type && !t.IsExternal && t.DeliveryMethod !== 'External')
    .findIndex((t) => t.Index === index);
  const native = matches.filter((t) => !t.isExternal)[ordinal];
  return native ? { id: native.id } : undefined;
}
