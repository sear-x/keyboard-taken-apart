import type { Keyboard } from '../keyboard/keyboard';
import { WELL_OPEN } from '../keyboard/materials';
import { CapMove } from '../keyboard/keycaps';
import { KEYS, ROWS } from '../keyboard/layout';
import { LAYER_COUNT, liftsAt, rowLagAt } from './timeline';

export interface Layers {
  /**
   * Put every layer where position `t` says, with gaps scaled by `scale`. Returns true if anything
   * moved since the last call.
   */
  apply(t: number, scale: number): boolean;
  /** Current lift of each layer in millimetres, top layer first. */
  readonly lifts: readonly number[];
}

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

/**
 * Moves the layers. Each is one object and moves as a whole. The keycaps also move row by row
 * within their layer while it is on its way, which costs their sixty-seven positions on those
 * frames only.
 *
 * Two things follow the layers so the picture stays true as it opens:
 *  - the shade the keycaps cast on the plate, which is baked into the plate, fades as they leave;
 *  - the inside of the case's well, baked dark, brightens once it stands open.
 * The main light's shadows follow too, but that is asked of the light's owner by the section
 * (apart/section.ts, lighting/light-rig.ts), not done here.
 */
export function createLayers(keyboard: Keyboard): Layers {
  const lifts = new Array<number>(LAYER_COUNT).fill(0);
  const next = new Array<number>(LAYER_COUNT).fill(0);
  const rest = keyboard.layers.map((object) => object.position.y);
  const rowLags = new Array<number>(ROWS).fill(0);

  return {
    lifts,
    apply(t, scale) {
      liftsAt(t, scale, next);
      let changed = false;
      for (let i = 0; i < LAYER_COUNT; i += 1) {
        if (next[i] === lifts[i]) continue;
        lifts[i] = next[i];
        keyboard.layers[i].position.y = rest[i] + next[i];
        changed = true;
      }
      if (!changed) return false;

      // The keycaps' rows follow one another (timeline.ts `rowLag`).
      for (let row = 0; row < ROWS; row += 1) rowLags[row] = rowLagAt(t, scale, row);
      for (const key of KEYS) keyboard.keycaps.move(key.index, CapMove.Row, rowLags[key.row]);

      const [caps, , plate] = lifts;
      // The caps' shade has left the plate once they are a couple of centimetres clear of it.
      keyboard.plateShade.value = 1 - clamp01((caps - plate) / 22);
      // The well is open to the light once the plate has lifted out of it.
      WELL_OPEN.value[0] = clamp01(plate / 25);
      return true;
    },
  };
}
