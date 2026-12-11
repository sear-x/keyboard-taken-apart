import { SceneClock, type Clock } from './clock';
import type { FrameStats } from './stats';

/** Update and draw one frame. Return true while anything is still moving. */
export type FrameFn = (clock: Clock) => boolean;

export interface Loop {
  /** Advance by exactly `seconds` and draw. Used by the capture script and by tests. */
  step(seconds: number): void;
  /** Something changed (input, scroll): make sure a frame runs. */
  invalidate(): void;
  /** Draw the current moment again, now, without advancing time (a resize has cleared the canvas). */
  redraw(): void;
  stop(): void;
}

/**
 * In real time, one frame can cover at most this long. A tab that was in the background for a minute
 * must not arrive as a single one-minute step. Springs are exact at any step (see motion/spring.ts);
 * this cap is about not teleporting things the visitor never saw move.
 */
const MAX_REAL_STEP = 1 / 15;
const WAKE_STEP = 1 / 60;

/**
 * Draws only while something moves. When `frame` reports that everything is at rest the loop
 * stops asking for frames, and `invalidate` starts it again. An idle page costs no battery.
 *
 * In manual mode nothing runs on its own: the caller drives time with `step`.
 */
export function startLoop(frame: FrameFn, manual: boolean, stats: FrameStats | null): Loop {
  const clock = new SceneClock();
  let raf = 0;
  let last = 0;

  const run = () => {
    if (!stats) return frame(clock);
    const start = performance.now();
    const moving = frame(clock);
    stats.record(performance.now() - start);
    return moving;
  };

  const tick = (now: number) => {
    raf = 0;
    // Waking from rest: whatever woke us (a key press) happened up to a frame ago. Counting this
    // frame as one frame of time lets the response start now instead of on the frame after.
    const elapsed = last === 0 ? WAKE_STEP : (now - last) / 1000;
    last = now;
    clock.advance(Math.min(elapsed, MAX_REAL_STEP));
    if (run()) schedule();
    else last = 0; // at rest: the next frame, whenever it comes, starts from zero elapsed time
  };

  const schedule = () => {
    if (!manual && raf === 0) raf = requestAnimationFrame(tick);
  };

  if (!manual) {
    document.addEventListener('visibilitychange', () => {
      last = 0;
    });
    schedule();
  }

  return {
    step(seconds) {
      clock.advance(seconds);
      run();
    },
    invalidate: schedule,
    redraw() {
      clock.hold();
      if (run()) schedule();
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}
