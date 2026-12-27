// The horizontal RNW ScrollView is an input surface. Give it room for
// repeated strokes in either direction, and recenter only once it is idle.
export const SCROLL_CENTER = 4096;
export const DRAG_SLOP = 10;
const IDLE_MS = 160;

type CarouselInput = {
  // Return false while the previous cover is still animating into place.
  drag: (distance: number, replay?: boolean) => boolean | void;
  release: (distance: number) => void;
  center: () => void;
};

type Stroke = { distance: number; ended: boolean };

export function getScrollSnap(distance: number, width: number, rendered = distance) {
  // A one-to-one drag shouldn't require an increasingly long stroke on
  // large monitors. Use the actual movement, never the system fling target.
  const progress = Math.min(Math.abs(rendered) / width, 1);
  const commit = Math.abs(distance) >= Math.min(width * 0.22, 128);
  return {
    target: commit ? Math.sign(distance) * width : 0,
    duration: commit ? Math.round(420 * Math.sqrt(1 - progress)) : 220,
  };
}

export function createCarouselScroll(width: number, input: CarouselInput) {
  let origin = SCROLL_CENTER;
  let last = SCROLL_CENTER;
  let touching = false;
  let ignoreInertia = false;
  let moved = false;
  let stroke: Stroke | undefined;
  const pending: Stroke[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function drag(distance: number) {
    if (!stroke && Math.abs(distance) < DRAG_SLOP) return;
    moved = true;
    stroke ??= { distance, ended: false };
    stroke.distance = distance;
    // Coalesce positions within a stroke, preserving distinct finger lifts.
    if (pending[pending.length - 1] === stroke) return;
    if (pending.length || input.drag(distance) === false) pending.push(stroke);
  }

  function finish() {
    if (!stroke) return;
    stroke.ended = true;
    if (!pending.length) input.release(stroke.distance);
    else if (!getScrollSnap(stroke.distance, width).target) pending.pop();
    stroke = undefined;
  }

  function resume() {
    const next = pending[0];
    // A completed stroke has no live movement left. Animate from rest so
    // its last offset doesn't appear as a jump between the two covers.
    if (!next || input.drag(next.distance, next.ended) === false) return;
    pending.shift();
    if (next.ended) input.release(next.distance);
  }

  function reset() {
    if (touching) return;
    clearTimeout(timer);
    finish();
    ignoreInertia = false;
    origin = last = SCROLL_CENTER;
    input.center();
  }

  function waitForIdle() {
    clearTimeout(timer);
    if (!touching) timer = setTimeout(reset, IDLE_MS);
  }

  function end() {
    if (!touching) return;
    touching = false;
    // Wheel input can report a projected begin/end pair before any motion.
    // In that case the following momentum frames are the actual input.
    if (!moved) origin = last;
    else {
      ignoreInertia = true;
      finish();
    }
    waitForIdle();
  }

  return {
    active: () => !!stroke || pending.length > 0,
    begin(x: number) {
      clearTimeout(timer);
      if (touching) finish();
      // A new contact can interrupt inertia far from the initial center.
      // Use that contact as the origin, even for a change of direction.
      origin = x;
      touching = true;
      moved = false;
      ignoreInertia = false;
    },
    scroll(x: number) {
      last = x;
      if (!touching && !stroke && Math.abs(x - SCROLL_CENTER) < 1) return;
      waitForIdle();
      if (ignoreInertia) return;
      let dx = origin - x;
      while (touching && width >= DRAG_SLOP && Math.abs(dx) >= width) {
        // A deliberate continuous drag may cross a full cover. Carry the
        // rest of the motion forward without waiting for another contact.
        const page = Math.sign(dx) * width;
        drag(page);
        finish();
        origin -= page;
        dx -= page;
      }
      drag(dx);
    },
    end,
    reset,
    resume,
    dispose: () => clearTimeout(timer),
  };
}
