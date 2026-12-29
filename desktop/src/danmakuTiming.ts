// Native progress is sampled before the report crosses the JS queue. Compensate
// only while the media clock is advancing, including at non-unit playback rates.
export function reportedMediaTime(
  position: number,
  sampledAt: number,
  playing: boolean,
  rate: number,
  now = Date.now(),
) {
  const age = now - sampledAt;
  if (!playing || !(age > 0 && age < 2000)) return position;
  return position + age * rate;
}

export function scrollTiming(durationMs: number, elapsedMs: number, rate: number) {
  const progress = Math.min(1, Math.max(0, elapsedMs / durationMs));
  return { progress, remainingMs: (durationMs * (1 - progress)) / rate };
}
