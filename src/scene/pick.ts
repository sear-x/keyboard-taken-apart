import { PLATE, STACK, SWITCH } from '../keyboard/dimensions';
import { KEYS } from '../keyboard/layout';
import { BOARD_POSE } from '../keyboard/shape';
import { UNIT } from '../keyboard/dimensions';
import { LENS, type SolvedView } from './view';

/**
 * Which key is under a point on the screen. Plain arithmetic from the same camera numbers the
 * picture is drawn with: a ray from the eye through the point, met with the plane the keycap tops
 * lie in, then looked up in the key layout.
 */

/** Height of that plane above the plate: about the middle of the keycaps' tops. */
const TOPS = STACK.capBottom + 7.4;
const COS = Math.cos(BOARD_POSE.angle);
const SIN = Math.sin(BOARD_POSE.angle);
const TAN_HALF = Math.tan((LENS.fov * Math.PI) / 360);
/** A press between two keys belongs to neither: this much of each key's edge does not count, mm. */
const EDGE = 0.4;

const hit: [number, number] = [0, 0];

/** Where the ray through screen point (x, y) meets the plane `height` above the plate, in the plate's frame. */
function meet(view: SolvedView, x: number, y: number, width: number, height: number, plane: number): boolean {
  const [ex, ey, ez] = view.position;
  // Camera axes, as in scene/view.ts.
  let zx = ex - view.target[0];
  let zy = ey - view.target[1];
  let zz = ez - view.target[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl;
  zy /= zl;
  zz /= zl;
  let xx = zz;
  let xz = -zx;
  const xl = Math.hypot(xx, xz) || 1;
  xx /= xl;
  xz /= xl;
  const yx = zy * xz;
  const yy = zz * xx - zx * xz;
  const yz = -zy * xx;

  const ndcX = (x / width) * 2 - 1;
  const ndcY = 1 - (y / height) * 2;
  const across = (ndcX - 2 * view.shiftRight) * TAN_HALF * view.aspect;
  const upward = (ndcY + 2 * view.shiftDown) * TAN_HALF;
  const dx = xx * across + yx * upward - zx;
  const dy = yy * upward - zy;
  const dz = xz * across + yz * upward - zz;

  // World to the plate's frame (the board is tilted about x and lifted; keyboard/shape.ts).
  const oy = (ey - BOARD_POSE.lift) * COS + ez * SIN;
  const oz = -(ey - BOARD_POSE.lift) * SIN + ez * COS;
  const ry = dy * COS + dz * SIN;
  const rz = -dy * SIN + dz * COS;
  if (Math.abs(ry) < 1e-6) return false;
  const along = (plane - oy) / ry;
  if (along <= 0) return false;
  hit[0] = ex + dx * along;
  hit[1] = oz + rz * along;
  return true;
}

function keyAt(px: number, pz: number): number {
  for (const key of KEYS) {
    if (Math.abs(pz - key.cz) > UNIT / 2 - EDGE) continue;
    if (Math.abs(px - key.cx) <= (key.w * UNIT) / 2 - EDGE) return key.index;
  }
  return -1;
}

/** How far a pulled key's cap and its switch stand above their seats, millimetres. */
export interface Raised {
  cap: number;
  body: number;
}

/** Heights above the plate at which a lifted cap, and a lifted switch, are looked for: bottom to top of each. */
const CAP_SLICES = [STACK.capBottom + 0.5, STACK.capBottom + 4, TOPS] as const;
const BODY_SLICES = [-PLATE.toPcb, -1, 2.5, STACK.housingTop + 3] as const;
const BODY_HALF = SWITCH.footprint / 2;

/**
 * The pulled key whose cap or switch is under the point, or -1. Both stand in the air, so each is
 * looked for as a solid: the ray is met with a few level slices through it, bottom to top.
 */
function raisedAt(view: SolvedView, x: number, y: number, width: number, height: number, raised: ReadonlyMap<number, Raised>): number {
  for (const [index, lift] of raised) {
    if (lift.cap < 1) continue;
    const key = KEYS[index];
    const halfWidth = (key.w * UNIT) / 2;
    for (const slice of CAP_SLICES) {
      if (!meet(view, x, y, width, height, slice + lift.cap)) continue;
      if (Math.abs(hit[0] - key.cx) <= halfWidth && Math.abs(hit[1] - key.cz) <= UNIT / 2) return index;
    }
    for (const slice of BODY_SLICES) {
      if (!meet(view, x, y, width, height, slice + lift.body)) continue;
      if (Math.abs(hit[0] - key.cx) <= BODY_HALF && Math.abs(hit[1] - key.cz) <= BODY_HALF) return index;
    }
  }
  return -1;
}

/**
 * The key under screen point (x, y), or -1. `width` and `height` are the canvas's size in CSS
 * pixels. `raised` lists the keys pulled out of the board. A pulled key's cap and switch are in
 * front of everything else, so they are looked for first: a click on either is a click on that
 * key, never on the key that happens to be behind it (owner's testing after M4, item 8).
 */
export function pickKey(
  view: SolvedView,
  x: number,
  y: number,
  width: number,
  height: number,
  raised?: ReadonlyMap<number, Raised>,
): number {
  if (raised && raised.size > 0) {
    const lifted = raisedAt(view, x, y, width, height, raised);
    if (lifted >= 0) return lifted;
  }
  if (!meet(view, x, y, width, height, TOPS)) return -1;
  const index = keyAt(hit[0], hit[1]);
  // The place a raised key left is its switch's empty square, not a key.
  return index >= 0 && raised && (raised.get(index)?.cap ?? 0) >= 1 ? -1 : index;
}

/**
 * The other way round: where the point [x, z] of the plate (millimetres, at the height of the
 * keycap tops) is on the screen, in CSS pixels.
 */
export function pointOnScreen(view: SolvedView, x: number, z: number, width: number, height: number): [number, number] {
  // Plate frame to world (see keyboard/shape.ts, boardToWorld).
  const wy = TOPS * COS - z * SIN + BOARD_POSE.lift;
  const wz = TOPS * SIN + z * COS;
  const m = view.viewProjection;
  const w = m[3] * x + m[7] * wy + m[11] * wz + m[15];
  return [
    (0.5 + (0.5 * (m[0] * x + m[4] * wy + m[8] * wz + m[12])) / w) * width,
    (0.5 - (0.5 * (m[1] * x + m[5] * wy + m[9] * wz + m[13])) / w) * height,
  ];
}

/** Where screen point (x, y) lies on the plate: [x, z] in millimetres, or null if it misses the plane. */
export function pointOnBoard(view: SolvedView, x: number, y: number, width: number, height: number): [number, number] | null {
  return meet(view, x, y, width, height, TOPS) ? [hit[0], hit[1]] : null;
}
