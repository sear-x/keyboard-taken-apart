/**
 * The bookkeeping behind key input, with no browser in it so it can be tested.
 *
 * Events arrive at any moment; the scene reads them once per frame. Several can land inside one
 * frame, so each frame reports what the scene must do to end up showing the truth:
 *  - `released` first, then `pressed` (apply them in that order);
 *  - a key that went down and came back up inside one frame is shown down for that frame and
 *    released on the next (`more` is true so the caller draws that next frame);
 *  - down, up, down inside one frame is one press that is still held.
 */
export interface KeyFrame {
  /** Apply before `pressed`. */
  released: readonly number[];
  pressed: readonly number[];
  /** A release is waiting for the next frame: keep drawing. */
  more: boolean;
}

export class KeyQueue {
  private readonly held = new Set<number>();
  /** `index * 2 + 1` for down, `index * 2` for up, in arrival order. */
  private readonly events: number[] = [];
  private readonly deferred: number[] = [];
  private readonly pressed: number[] = [];
  private readonly released: number[] = [];
  private readonly frame = { pressed: this.pressed, released: this.released, more: false };

  /** Returns false if the key was already down (nothing changed). */
  down(index: number): boolean {
    if (this.held.has(index)) return false;
    this.held.add(index);
    this.events.push(index * 2 + 1);
    return true;
  }

  /** Returns false if the key was not down. */
  up(index: number): boolean {
    if (!this.held.delete(index)) return false;
    this.events.push(index * 2);
    return true;
  }

  /** A press with no hold: for keys that report only one event per stroke. */
  tap(index: number): boolean {
    if (this.held.has(index)) return false;
    this.events.push(index * 2 + 1, index * 2);
    return true;
  }

  /** Let go of everything. Returns false if nothing was held. */
  releaseAll(): boolean {
    if (this.held.size === 0) return false;
    for (const index of this.held) this.events.push(index * 2);
    this.held.clear();
    return true;
  }

  isHeld(index: number): boolean {
    return this.held.has(index);
  }

  /** Call once per frame. The returned object and its arrays are reused. */
  sample(): KeyFrame {
    const { pressed, released, deferred, events } = this;
    pressed.length = 0;
    released.length = 0;
    // Releases held over from the previous frame.
    for (const index of deferred) released.push(index);
    deferred.length = 0;

    for (const event of events) {
      const index = event >> 1;
      if (event & 1) {
        if (!pressed.includes(index)) pressed.push(index);
        // Down again after an up in this same frame: it is simply still held.
        const waiting = deferred.indexOf(index);
        if (waiting >= 0) deferred.splice(waiting, 1);
      } else if (pressed.includes(index)) {
        if (!deferred.includes(index)) deferred.push(index);
      } else if (!released.includes(index)) {
        released.push(index);
      }
    }
    events.length = 0;
    this.frame.more = deferred.length > 0;
    return this.frame;
  }
}
