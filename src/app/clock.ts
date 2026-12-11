/**
 * Scene time. Everything that moves reads time from here, never from Date, performance.now
 * or event.timeStamp, so the capture script can step the same motion frame by frame.
 */
export interface Clock {
  /** Seconds since start. */
  readonly time: number;
  /** Seconds since the previous frame. Zero on a redraw that does not advance time. */
  readonly delta: number;
  /** Frames advanced so far. */
  readonly frame: number;
}

export class SceneClock implements Clock {
  time = 0;
  delta = 0;
  frame = 0;

  /** Advance by exactly `seconds`. No hidden cap: the caller decides what a sane step is. */
  advance(seconds: number): void {
    this.delta = Math.max(seconds, 0);
    this.time += this.delta;
    this.frame += 1;
  }

  /** Prepare a redraw of the current moment: time stands still. */
  hold(): void {
    this.delta = 0;
  }
}
