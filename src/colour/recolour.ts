import { Color, type BufferAttribute, type Mesh, type Object3D } from 'three';
import { COLOURWAYS, type Colourway } from '../keyboard/colourways';
import type { Keyboard } from '../keyboard/keyboard';
import { CapMove } from '../keyboard/keycaps';
import { KEYS, ROWS } from '../keyboard/layout';
import { CASE_TINT } from '../keyboard/materials';
import { CASE_HALF } from '../keyboard/shape';

/**
 * How a change of colourway is shown (owner's round after M4, item 2; D-121). Two candidates,
 * for the owner to choose between:
 *  - `wave`: the change spreads across the board from the swatch that was chosen. Each key dips
 *    as the wave reaches it, like a press travelling outward, and comes up in its new colour.
 *  - `rows`: row by row from the back, each key lifts off its switch, changes colour at the top
 *    and settles again.
 * In both the case changes colour behind the same front. With "reduce motion" there is no
 * travelling front and nothing moves: every key and the case fade to the new colour together.
 */
export type RecolourStyle = 'wave' | 'rows';

export const RECOLOUR = {
  wave: {
    /** Millimetres per second the front travels. The board is crossed in about four tenths of a second. */
    speed: 730,
    /** Seconds each key takes to dip and come back. */
    key: 0.34,
    /** Millimetres down at the lowest point. */
    dip: 1.6,
    /**
     * The colour changes between these shares of the key's own time: centred on the bottom of the
     * dip, and short, so the colour is seen to change where the wave is and nowhere else.
     */
    turn: [0.38, 0.62],
    caseEdge: 46,
  },
  rows: {
    /** Seconds between one row starting and the next. */
    rowGap: 0.086,
    /** Seconds the start runs along a row, left to right. */
    across: 0.08,
    key: 0.5,
    /**
     * Millimetres up at the highest point: straight up, and less than the height of the cross on
     * the switch's stem (3.6 mm), so the cap never leaves its switch and nothing shows under it.
     */
    lift: 3,
    turn: [0.36, 0.6],
    caseEdge: 30,
  },
  /**
   * A new choice while keys are still moving: seconds over which a key lets go of wherever the
   * abandoned change had it. Without this a key caught half-way down stood still there until its
   * new turn came and then jumped to rest (animation review after the verdict round, D-139).
   */
  letGo: 0.18,
  /** "Reduce motion": seconds for the fade. */
  calmSeconds: 0.15,
} as const;

export interface Recolour {
  /**
   * Change to `name`. `origin` is where on the plate the change starts from ([x, z], millimetres),
   * or null for the middle. With `animate` false the board simply is the new colourway.
   */
  set(name: Colourway, origin: readonly [number, number] | null, style: RecolourStyle, animate: boolean): void;
  /** Advance by `seconds`. Returns true while anything is still changing. */
  step(seconds: number, calm: boolean): boolean;
}

/** Near enough the curve between light and how bright it looks. */
const SEEN = 2.2;

const smooth = (from: number, to: number, value: number): number => {
  const x = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return x * x * (3 - 2 * x);
};

/** Give every part of `object` painted in `from` the colour `to` (the case-coloured parts inside the case). */
function repaint(object: Object3D, from: Color, to: Color): void {
  object.traverse((child) => {
    const colours = (child as Mesh).geometry?.getAttribute('color') as BufferAttribute | undefined;
    if (!colours) return;
    for (let i = 0; i < colours.count; i += 1) {
      const same =
        Math.abs(colours.getX(i) - from.r) < 1e-3 && Math.abs(colours.getY(i) - from.g) < 1e-3 && Math.abs(colours.getZ(i) - from.b) < 1e-3;
      if (same) colours.setXYZ(i, to.r, to.g, to.b);
    }
    colours.needsUpdate = true;
  });
}

export function createRecolour(keyboard: Keyboard, initial: Colourway): Recolour {
  const count = KEYS.length;
  /** Linear colour of each key: shown now, at the start of the change, and when it is over. */
  const now = new Float32Array(count * 3);
  const from = new Float32Array(count * 3);
  const to = new Float32Array(count * 3);
  /** Seconds until each key's turn; and how far through its own change it is, 0..1 (1: done). */
  const wait = new Float32Array(count);
  const along = new Float32Array(count).fill(1);
  /** Millimetres each key stands off its rest now (up is positive), and what is left of an abandoned change: where it was, and how long ago. */
  const offset = new Float32Array(count);
  const leftAt = new Float32Array(count);
  const leftFor = new Float32Array(count).fill(1);
  const colour = new Color();
  const groupColour = (name: Colourway, index: number): Color => colour.set(COLOURWAYS[name][KEYS[index].group]);

  for (let i = 0; i < count; i += 1) groupColour(initial, i).toArray(now, i * 3);

  let style: RecolourStyle = 'wave';
  let calmFade = false;
  let active = false;
  /** The case: its settled colour, and the front of the colour arriving. */
  const caseNow = new Color(COLOURWAYS[initial].case);
  const caseTo = new Color(COLOURWAYS[initial].case);
  let caseAlong = 1;
  let caseSpeed = 0;
  let caseEnd = 0;
  let caseStart = 0;
  /** Where the case's front is, millimetres from where it started. Behind zero: not yet set off. */
  let caseFront = 0;

  const settleCase = (): void => {
    if (keyboard.interior) repaint(keyboard.interior, caseNow, caseTo);
    caseNow.copy(caseTo);
    for (const material of CASE_TINT.materials) material.color.copy(caseNow);
    CASE_TINT.wave.value[2] = 0;
    keyboard.caseColour = caseNow.getHex();
    caseAlong = 1;
  };

  return {
    set(name, origin, wanted, animate) {
      // A change arriving while another is under way starts from what is on screen: each key
      // carries on from the colour it has reached. The case can show only one front at a time, so
      // it takes whichever of its two colours covers more of it: the old one if the front had
      // not yet crossed half-way (so a change of mind straight after a click does not flash the
      // abandoned colour over the whole case), otherwise the one it was heading for.
      if (caseAlong < 1) {
        if (caseFront - caseStart < (caseEnd - caseStart) * 0.5) caseTo.copy(caseNow);
        settleCase();
      }
      const def = COLOURWAYS[name];
      style = wanted;
      calmFade = false;
      const [ox, oz] = origin ?? [0, 0];
      for (let i = 0; i < count; i += 1) {
        from.set(now.subarray(i * 3, i * 3 + 3), i * 3);
        groupColour(name, i).toArray(to, i * 3);
        const key = KEYS[i];
        wait[i] =
          style === 'wave'
            ? Math.hypot(key.cx - ox, key.cz - oz) / RECOLOUR.wave.speed
            : key.row * RECOLOUR.rows.rowGap + ((key.cx + CASE_HALF.width) / (2 * CASE_HALF.width)) * RECOLOUR.rows.across;
        along[i] = 0;
        leftAt[i] = offset[i];
        leftFor[i] = offset[i] === 0 ? 1 : 0;
      }
      caseTo.set(def.case);
      if (!animate) {
        for (let i = 0; i < count; i += 1) {
          now.set(to.subarray(i * 3, i * 3 + 3), i * 3);
          keyboard.keycaps.setColour(i, now[i * 3], now[i * 3 + 1], now[i * 3 + 2]);
          keyboard.keycaps.move(i, CapMove.Wave, 0);
          keyboard.switches.setDip(i, 0);
          along[i] = 1;
          offset[i] = 0;
          leftFor[i] = 1;
        }
        settleCase();
        active = false;
        return;
      }
      if (!caseTo.equals(caseNow)) {
        CASE_TINT.to.value.copy(caseTo);
        const wave = CASE_TINT.wave.value;
        if (style === 'wave') {
          wave.set([ox, oz, 0.001, RECOLOUR.wave.caseEdge]);
          caseSpeed = RECOLOUR.wave.speed;
          caseEnd = Math.hypot(CASE_HALF.width + Math.abs(ox), CASE_HALF.depth + Math.abs(oz)) + RECOLOUR.wave.caseEdge;
        } else {
          // A front from far behind the board is as good as straight: it crosses back to front, with the rows.
          const far = 4000;
          wave.set([0, -far, far - CASE_HALF.depth - RECOLOUR.rows.caseEdge, RECOLOUR.rows.caseEdge]);
          const seconds = ROWS * RECOLOUR.rows.rowGap + RECOLOUR.rows.key * 0.6;
          caseEnd = far + CASE_HALF.depth + RECOLOUR.rows.caseEdge * 2;
          caseSpeed = (caseEnd - wave[2]) / seconds;
        }
        // The keys change colour half-way through their dip, a moment after the front reaches
        // them. The case's front sets off that much later, so case and keys change together.
        caseFront = wave[2] - (style === 'wave' ? RECOLOUR.wave.speed * RECOLOUR.wave.key * 0.5 - RECOLOUR.wave.caseEdge * 0.5 : 0);
        caseStart = caseFront;
        wave[2] = Math.max(caseFront, 0);
        caseAlong = 0;
      }
      active = true;
    },
    step(seconds, calm) {
      if (!active) return false;
      if (calm) calmFade = true;
      let moving = false;
      const spec = RECOLOUR[style];
      for (let i = 0; i < count; i += 1) {
        if (along[i] >= 1 && leftFor[i] >= 1) continue;
        // What an abandoned change left of this key's movement eases away from where it was, quickly
        // at first, whether or not the key's new turn has come.
        let left = 0;
        if (leftFor[i] < 1) {
          leftFor[i] = calmFade ? 1 : Math.min(leftFor[i] + seconds / RECOLOUR.letGo, 1);
          const gone = 1 - (1 - leftFor[i]) ** 2;
          left = leftAt[i] * (1 - gone);
          if (leftFor[i] < 1) moving = true;
        }
        let swing = 0;
        const waiting = !calmFade && wait[i] > 0;
        if (waiting) {
          wait[i] -= seconds;
          moving = true;
        }
        if (along[i] < 1 && !(waiting && wait[i] > 0)) {
          along[i] = Math.min(along[i] + seconds / (calmFade ? RECOLOUR.calmSeconds : spec.key), 1);
          const p = along[i];
          const mix = calmFade ? p : smooth(spec.turn[0], spec.turn[1], p);
          const base = i * 3;
          // Mixed as the eye sees brightness, not as light adds up: half-way through, the key looks
          // half-way. Mixed as light, a key going dark stayed bright until the end of its turn and a
          // key going bright jumped at the start, so the colour ran behind or ahead of the wave
          // depending on the colours (owner: "the colour change doesn't match the wave"; D-137).
          for (let c = 0; c < 3; c += 1) {
            const a = Math.pow(from[base + c], 1 / SEEN);
            const b = Math.pow(to[base + c], 1 / SEEN);
            now[base + c] = mix >= 1 ? to[base + c] : Math.pow(a + (b - a) * mix, SEEN);
          }
          keyboard.keycaps.setColour(i, now[base], now[base + 1], now[base + 2]);
          // Down and back (a dip), or up and back (a lift): a half sine, at rest at both ends.
          swing = calmFade ? 0 : Math.sin(Math.PI * p) * (style === 'wave' ? -RECOLOUR.wave.dip : RECOLOUR.rows.lift);
          if (p < 1) moving = true;
        }
        offset[i] = swing + left;
        keyboard.keycaps.move(i, CapMove.Wave, offset[i]);
        // A dip is a press: the stem under the cap goes down with it, so the cap never passes
        // through its switch (owner's testing after M4, item 2).
        keyboard.switches.setDip(i, Math.max(-offset[i], 0));
      }
      if (caseAlong < 1) {
        if (calmFade) {
          caseAlong = Math.min(caseAlong + seconds / RECOLOUR.calmSeconds, 1);
          // No front: the whole case goes over together.
          CASE_TINT.wave.value.set([0, 0, 100000 * caseAlong + 0.001, 100000]);
          for (const material of CASE_TINT.materials) material.color.copy(caseNow).lerp(caseTo, caseAlong);
          CASE_TINT.wave.value[2] = 0;
        } else {
          caseFront += caseSpeed * seconds;
          CASE_TINT.wave.value[2] = Math.max(caseFront, 0);
          if (caseFront >= caseEnd) caseAlong = 1;
        }
        if (caseAlong >= 1) settleCase();
        else moving = true;
      }
      active = moving;
      return moving;
    },
  };
}
