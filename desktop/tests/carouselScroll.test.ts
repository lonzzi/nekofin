import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SCROLL_CENTER as center,
  createCarouselScroll,
  getScrollSnap,
} from '../src/carouselScroll';

function gesture(width = 1000) {
  const input = { drag: vi.fn(), release: vi.fn(), center: vi.fn() };
  const scroll = createCarouselScroll(width, input);
  return { input, scroll };
}

describe('Windows home carousel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([600, 1000, 1920])(
    'keeps movement one-to-one at width %i and ignores the fling tail',
    (width) => {
      const { input, scroll } = gesture(width);
      scroll.begin(center);
      scroll.scroll(center + 70);
      expect(input.drag).toHaveBeenCalledWith(-70);
      vi.advanceTimersByTime(500);
      expect(input.release).not.toHaveBeenCalled();
      scroll.end();
      scroll.scroll(center + 600);
      scroll.reset();
      scroll.end();
      scroll.scroll(center);
      vi.runAllTimers();
      expect(input.release.mock.calls).toEqual([[-70]]);
      expect(getScrollSnap(-70, width).target).toBe(0);
      expect(input.drag).toHaveBeenCalledTimes(1);
      expect(input.center).toHaveBeenCalledOnce();
      expect(scroll.active()).toBe(false);
    },
  );

  it.each([-1, 1])('starts a new stroke during inertia, direction %i', (direction) => {
    const { input, scroll } = gesture();
    scroll.begin(center);
    scroll.scroll(center + 180);
    scroll.end();
    scroll.scroll(center + 310);
    scroll.begin(center + 310);
    scroll.scroll(center + 310 + direction * 170);
    scroll.end();
    scroll.scroll(center + 750);
    scroll.reset();
    expect(input.drag.mock.calls).toEqual([[-180], [-direction * 170]]);
    expect(input.release.mock.calls).toEqual(input.drag.mock.calls);
    expect(input.center).toHaveBeenCalledOnce();
  });

  it('coalesces updates during animation without dropping a second or third stroke', () => {
    const { input, scroll } = gesture();
    let animating = false;
    input.drag.mockImplementation(() => !animating);
    input.release.mockImplementation(() => {
      animating = true;
    });
    for (const x of [center, center + 210, center + 420]) {
      scroll.begin(x);
      scroll.scroll(x + 80);
      scroll.scroll(x + 160);
      scroll.end();
    }
    scroll.reset();
    scroll.resume();
    expect(input.release).toHaveBeenCalledOnce();
    animating = false;
    scroll.resume();
    expect(input.release).toHaveBeenCalledTimes(2);
    animating = false;
    scroll.resume();
    expect(input.release.mock.calls).toEqual([[-160], [-160], [-160]]);
    expect(input.drag.mock.lastCall).toEqual([-160, true]);
    expect(scroll.active()).toBe(false);
  });

  it('continues past one cover while fingers remain down', () => {
    const { input, scroll } = gesture(800);
    scroll.begin(center);
    scroll.scroll(center - 790);
    scroll.scroll(center - 970);
    scroll.end();
    scroll.scroll(center - 2000);
    scroll.reset();
    expect(input.release.mock.calls).toEqual([[800], [170]]);
  });

  it('handles a wheel that reports projected begin/end before the first offset', () => {
    const { input, scroll } = gesture();
    scroll.begin(center + 160);
    scroll.end();
    scroll.scroll(center + 5);
    expect(scroll.active()).toBe(false);
    scroll.scroll(center + 160);
    expect(scroll.active()).toBe(true);
    scroll.reset();
    expect(input.release.mock.calls).toEqual([[-160]]);
  });

  it('settles over a longer interval and preserves the release direction', () => {
    expect(getScrollSnap(-160, 1000).target).toBe(-1000);
    expect(getScrollSnap(160, 1000).target).toBe(1000);
    expect(getScrollSnap(160, 1000).duration).toBeGreaterThan(350);
    expect(getScrollSnap(1000, 1000).duration).toBe(0);
    expect(getScrollSnap(1000, 1000, 0).duration).toBe(420);
  });

  it('centers after a wheel pause and cancels the idle timer on unmount', () => {
    const { input, scroll } = gesture();
    scroll.scroll(center - 32);
    vi.runAllTimers();
    expect(input.center).toHaveBeenCalledOnce();
    scroll.scroll(center + 64);
    scroll.dispose();
    vi.runAllTimers();
    expect(input.release).toHaveBeenCalledOnce();
  });
});
