import { SWITCH } from '../keyboard/dimensions';
import { stepSpring, type SpringConfig, type SpringState } from '../motion/spring';

/**
 * How an on-screen key moves when its real key is pressed (DECISIONS.md, M1 motion entries).
 *
 * A real key reports only "down" and "up", never a position, so the press has two phases:
 *  - Down: the finger is driving. The cap travels the switch's full travel (3.9 mm, D-101) quickly and stops dead on
 *    the bottom of the housing. No overshoot: there is nowhere for a stem to go past the bottom.
 *  - Up: the switch's own spring returns it. It arrives with a little speed and bounces off the top
 *    of the housing. A stem cannot rise above its rest position, so the bounce is a small dip
 *    back down, not a hop upward.
 * Changing direction mid-travel only changes the spring's target; position and speed carry over.
 */
export const PRESS = {
  travel: SWITCH.totalTravel,
  /** Critically damped; covers 95% of the travel in about 30 ms. */
  down: { stiffness: 25_000, damping: 316 } satisfies SpringConfig,
  /** Slightly under-damped (ratio about 0.72): home in about 40 ms with a 0.15 mm rebound. */
  up: { stiffness: 17_000, damping: 188 } satisfies SpringConfig,
  /** "Reduce motion": the same return without the rebound. */
  upCalm: { stiffness: 17_000, damping: 261 } satisfies SpringConfig,
  /**
   * A key stays down at least this long, seconds, however quickly it was let go. A real tap lasts
   * about 0.12 s; a click that was down for one frame could not be seen at all (M4 round, item 5).
   */
  minDown: 0.085,
} as const;

const REST_POSITION = 2e-3; // mm
const REST_SPEED = 0.5; // mm/s

interface KeyState extends SpringState {
  held: boolean;
  active: boolean;
  /** Seconds since it was pressed. */
  downFor: number;
  /** Let go already, but still inside its minimum time down. */
  due: boolean;
}

export class KeyPresses {
  private readonly keys: KeyState[];
  constructor(count: number) {
    this.keys = Array.from({ length: count }, () => ({ position: 0, velocity: 0, held: false, active: false, downFor: 0, due: false }));
  }

  press(index: number): void {
    const key = this.keys[index];
    if (!key.held) key.downFor = 0;
    key.held = true;
    key.due = false;
    key.active = true;
  }

  release(index: number): void {
    const key = this.keys[index];
    if (key.held && key.downFor < PRESS.minDown) key.due = true;
    else key.held = false;
    key.active = true;
  }

  /** How far key `index` is pushed down, in millimetres, 0 to 4. */
  travel(index: number): number {
    return Math.abs(this.keys[index].position);
  }

  /**
   * Advance every moving key by `seconds`. `visit` is called for each key whose travel changed.
   * Returns true while any key is still moving.
   */
  step(seconds: number, calm: boolean, visit: (index: number, travel: number) => void): boolean {
    let moving = false;
    for (let index = 0; index < this.keys.length; index += 1) {
      const key = this.keys[index];
      if (!key.active) continue;

      // During the rebound the spring's own position is below zero; the stem is its mirror image.
      // Mirroring the state is exact for a spring heading to zero, and right for a new press.
      if (key.position < 0) {
        key.position = -key.position;
        key.velocity = -key.velocity;
      }
      if (key.held) {
        key.downFor += seconds;
        if (key.due && key.downFor >= PRESS.minDown) {
          key.due = false;
          key.held = false;
        }
      }
      if (key.held) {
        stepSpring(key, PRESS.travel, PRESS.down, seconds);
        if (key.position >= PRESS.travel - REST_POSITION) {
          // Bottomed out on the housing.
          key.position = PRESS.travel;
          key.velocity = 0;
          // At rest on the bottom once the minimum time down has been counted off: until then a
          // release may still have to wait for it.
          key.active = key.downFor < PRESS.minDown;
        }
      } else {
        stepSpring(key, 0, calm ? PRESS.upCalm : PRESS.up, seconds);
        if (Math.abs(key.position) < REST_POSITION && Math.abs(key.velocity) < REST_SPEED) {
          key.position = 0;
          key.velocity = 0;
          key.active = false;
        }
      }

      visit(index, Math.abs(key.position));
      if (key.active) moving = true;
    }
    return moving;
  }
}
