import type { Path } from 'three';
import { INTERIOR, PLATE, STABILISER, UNIT } from './dimensions';
import { FIELD, KEYS, type PlacedKey } from './layout';
import { blockerExtents, wellHalfExtents } from './shape';
import { polygonHole, rectHole, type Notch, type Point } from './sheet';

/**
 * The openings the plate has for the switches and stabilisers, as measured from the real plate's
 * drawing (DECISIONS.md D-100). The plate foam has the same openings half a millimetre tighter,
 * and the sheets below share the slot for the case's blocker, so all of it lives here.
 */

/** How far apart a key's two stabiliser posts are, each side of its switch; 0 if it has none. */
export function stabiliserSpacing(key: PlacedKey): number {
  if (key.w >= 6) return STABILISER.spacing.space;
  return key.w >= 2 ? STABILISER.spacing.short : 0;
}

/** Every stabilised key with its post spacing. */
export const STABILISED: ReadonlyArray<{ key: PlacedKey; spacing: number }> = KEYS.map((key) => ({
  key,
  spacing: stabiliserSpacing(key),
})).filter(({ spacing }) => spacing > 0);

const FRONT_ROW_Z = FIELD.depth / 2 - UNIT / 2;

function dedupe(points: Point[]): Point[] {
  return points.filter(([x, z], i) => {
    const [px, pz] = points[(i + points.length - 1) % points.length];
    return Math.abs(x - px) > 1e-6 || Math.abs(z - pz) > 1e-6;
  });
}

/** One wide slot through the switch, with a tab behind and in front of each post. */
function stabilisedHole(key: PlacedKey, spacing: number, half: number): Path {
  const outer = spacing + STABILISER.reach + (half - PLATE.cutout / 2);
  const inner = spacing - STABILISER.tab.inner;
  const back = key.cz - half;
  const front = key.cz + half;
  const backTab = key.row > 0 ? back - STABILISER.tab.back : back;
  const frontTab = front + STABILISER.tab.front;
  const x = key.cx;
  return polygonHole(
    dedupe([
      [x - outer, backTab],
      [x - inner, backTab],
      [x - inner, back],
      [x + inner, back],
      [x + inner, backTab],
      [x + outer, backTab],
      [x + outer, frontTab],
      [x + inner, frontTab],
      [x + inner, front],
      [x - inner, front],
      [x - inner, frontTab],
      [x - outer, frontTab],
    ]),
  );
}

/**
 * The closed openings for every key. `size` is the square for one switch: 14 mm in the plate,
 * 13 mm in the foam under it.
 */
export function keyHoles(size: number): Path[] {
  const half = size / 2;
  const grow = half - PLATE.cutout / 2;
  const holes: Path[] = [];
  for (const key of KEYS) {
    if (key.code === PLATE.openToFront) continue;
    const spacing = stabiliserSpacing(key);
    const wide = PLATE.wide[key.code];
    if (wide) {
      const [width, offset] = wide;
      const x = key.cx + offset;
      holes.push(rectHole(x - width / 2 - grow, key.cz - half, x + width / 2 + grow, key.cz + half));
    } else if (spacing > 0) {
      holes.push(stabilisedHole(key, spacing, half));
    } else {
      holes.push(rectHole(key.cx - half, key.cz - half, key.cx + half, key.cz + half));
    }
  }
  return holes;
}

/** The slot every sheet above the case foam has for the case's blocker. `hz` is the sheet's half-depth. */
export function blockerNotch(hz: number): Notch {
  const { x0, x1, back } = blockerExtents();
  const clear = PLATE.blockerClearance;
  return { x0: x0 - clear, x1: x1 + clear, depth: hz - back + clear };
}

/**
 * Slots open to the front edge of the plate and its foam: under the space bar's two stabiliser
 * posts, the one switch opening that is cut open to the edge, and the blocker's.
 */
export function frontNotches(size: number, hz: number): Notch[] {
  const half = size / 2;
  const open = KEYS.find((key) => key.code === PLATE.openToFront)!;
  return [
    ...STABILISER.spaceSlots.map(([x0, x1]) => ({ x0, x1, depth: hz - FRONT_ROW_Z + STABILISER.spaceSlotPastRow })),
    { x0: open.cx - half, x1: open.cx + half, depth: hz - open.cz + half },
    blockerNotch(hz),
  ];
}

/** The six slots for the mounting screws: four along the back edge, two along the front. */
export function mountNotches(): { back: Notch[]; front: Notch[] } {
  const { width, depth, back, front } = PLATE.mountSlots;
  const slot = (x: number): Notch => ({ x0: x - width / 2, x1: x + width / 2, depth });
  return { back: back.map(slot), front: front.map(slot) };
}

/**
 * The plate rests on the six blocks; the sheets under it have to pass them. Where the blocks are
 * is certain (under the plate's slots); that the lower sheets are notched for them is assumed.
 */
export function blockNotches(hz: number): { back: Notch[]; front: Notch[] } {
  const { block, blockClearance } = INTERIOR;
  const inner = wellHalfExtents().hz + block.inWall - block.depth;
  const half = block.width / 2 + blockClearance;
  const slot = (x: number): Notch => ({ x0: x - half, x1: x + half, depth: hz - inner + blockClearance });
  return { back: PLATE.mountSlots.back.map(slot), front: PLATE.mountSlots.front.map(slot) };
}
