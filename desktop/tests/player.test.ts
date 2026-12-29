import { describe, expect, it, vi } from 'vitest';

import { reportedMediaTime, scrollTiming } from '../src/danmakuTiming';
import { handlePlayerKey } from '../src/playerKeys';

const event = (key: string, code = key) => ({
  nativeEvent: { key, code },
  preventDefault: vi.fn(),
  stopPropagation: vi.fn(),
});

describe('Windows player shortcuts', () => {
  it.each([' ', 'Space', 'Spacebar'])('captures both phases of %j once per press', (key) => {
    const held = new Set<string>();
    const space = event(key, 'Space');
    expect(handlePlayerKey(space, true, held, false)).toBe('togglePause');
    expect(handlePlayerKey(space, true, held, false)).toBeUndefined();
    expect(handlePlayerKey(space, false, held, false)).toBeUndefined();
    expect(space.preventDefault).toHaveBeenCalledTimes(3);
    expect(space.stopPropagation).toHaveBeenCalledTimes(3);
    expect(handlePlayerKey(space, true, held, false)).toBe('togglePause');
  });
  it('leaves input, native menu and system shortcuts alone', () => {
    const held = new Set<string>();
    const space = event(' ', 'Space');
    expect(handlePlayerKey(space, true, held, true)).toBeUndefined();
    expect(
      handlePlayerKey(
        { ...space, nativeEvent: { ...space.nativeEvent, altKey: true } },
        true,
        held,
        false,
      ),
    ).toBeUndefined();
    expect(space.preventDefault).not.toHaveBeenCalled();
    expect(handlePlayerKey(event('Escape'), true, held, true)).toBe('escape');
  });
  it('repeats seeks and volume changes but never toggles fullscreen on auto-repeat', () => {
    const held = new Set<string>();
    for (const key of ['f', 'F11']) {
      expect(handlePlayerKey(event(key), true, held, false)).toBe('fullscreen');
      expect(handlePlayerKey(event(key), true, held, false)).toBeUndefined();
    }
    for (let i = 0; i < 2; i++) {
      expect(handlePlayerKey(event('ArrowRight'), true, held, false)).toBe('forward');
      expect(handlePlayerKey(event('ArrowDown'), true, held, false)).toBe('quieter');
    }
  });
});

describe('Windows danmaku timing', () => {
  it('accounts for time spent in the event queue only during playback', () => {
    expect(reportedMediaTime(5000, 1000, true, 1.5, 1120)).toBe(5180);
    expect(reportedMediaTime(5000, 1000, false, 1.5, 1120)).toBe(5000);
    expect(reportedMediaTime(5000, 1000, true, 1, 950)).toBe(5000);
  });
  it('preserves the spacing of late arrivals across speed changes', () => {
    const first = scrollTiming(4000, 200, 1);
    const second = scrollTiming(4000, 50, 1);
    expect(first.progress).toBeGreaterThan(second.progress);
    expect(second.remainingMs - first.remainingMs).toBeCloseTo(150);
    const resumed = scrollTiming(4000, 200, 2);
    expect(resumed.progress).toBe(first.progress);
    expect(resumed.remainingMs).toBe(first.remainingMs / 2);
    expect(scrollTiming(4000, 5000, 1)).toEqual({ progress: 1, remainingMs: 0 });
  });
});
