/**
 * A key lifts slightly while the mouse rests on it (BRIEF.md, "Type on it"; D-123).
 *
 * It rises quickly and sinks back a little slower; both ease out with no bounce, and a key that is
 * left half-way carries on from where it is. With "reduce motion" the lift is the same small
 * distance, simply quicker.
 */
export const HOVER = {
  /** Millimetres. About four pixels at the first screen's view: seen, not a jump. */
  lift: 1.1,
  /** Time constants, seconds: how long to cover about two thirds of what is left. */
  rise: 0.035,
  fall: 0.07,
} as const;

const REST = 0.01;

export class HoverLift {
  private readonly lifts = new Map<number, number>();
  private over = -1;

  /** The key under the mouse, or -1. */
  set(index: number): void {
    this.over = index;
    if (index >= 0 && !this.lifts.has(index)) this.lifts.set(index, 0);
  }

  /** Advance by `seconds`; `visit` gets each key whose lift changed. Returns true while any is moving. */
  step(seconds: number, visit: (index: number, lift: number) => void): boolean {
    let moving = false;
    for (const [index, lift] of this.lifts) {
      const target = index === this.over ? HOVER.lift : 0;
      let next = target + (lift - target) * Math.exp(-seconds / (target > lift ? HOVER.rise : HOVER.fall));
      if (Math.abs(next - target) < REST) next = target;
      if (next !== lift) visit(index, next);
      if (next === 0 && index !== this.over) this.lifts.delete(index);
      else this.lifts.set(index, next);
      if (next !== target) moving = true;
    }
    return moving;
  }
}
