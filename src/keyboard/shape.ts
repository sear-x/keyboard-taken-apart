import { BLOCKER, CASE, KEYCAP, UNIT } from './dimensions';
import { COLUMNS, FIELD } from './layout';

/**
 * The board's overall shape as plain numbers, with no 3D library behind them. The solid model
 * (case.ts, keycap-geometry.ts) and the opening's line drawing (opening/outline-geometry.ts) both
 * build from these, so the drawing and the object it turns into cannot drift apart.
 *
 * Everything is in the plate's own frame unless it says otherwise: +y is square to the plate,
 * +z is toward the typist, y = 0 is the plate's top surface.
 */

/** Keycap shape numbers not in the research table; chosen to match the reference close-ups. */
export const CAP_DETAIL = {
  baseCornerRadius: 1.5,
  topCornerRadius: 2.6,
  topFillet: 0.9,
  bottomBevel: 0.35,
  /** The top face sits toward the back of the base on Cherry profile. */
  topSetBack: 1.6,
  convexHeight: 0.9,
  /** How much narrower and shallower the top is than the base. */
  widthLoss: KEYCAP.base - KEYCAP.top.width,
  depthLoss: KEYCAP.base - KEYCAP.top.depth,
} as const;

/** Outer size of a cap's base for a key of the given width. */
export function capBaseWidth(widthUnits: number): number {
  return widthUnits * UNIT - (UNIT - KEYCAP.base);
}

/** Half-extents of the cap's top face (where legends are drawn), and where its centre sits. */
export function capTopArea(widthUnits: number): { halfWidth: number; halfDepth: number; centreZ: number } {
  return {
    halfWidth: (capBaseWidth(widthUnits) - CAP_DETAIL.widthLoss) / 2,
    halfDepth: (KEYCAP.base - CAP_DETAIL.depthLoss) / 2,
    centreZ: -CAP_DETAIL.topSetBack,
  };
}

const ANGLE = (CASE.typingAngleDeg * Math.PI) / 180;
const TAN = Math.tan(ANGLE);

/** Outer half-size of the case seen from above. */
export const CASE_HALF = {
  width: FIELD.width / 2 + CASE.bezel.side,
  depth: FIELD.depth / 2 + CASE.bezel.frontAndBack,
} as const;

/** Height of the case's underside at depth `z`: cut at the typing angle so it sits flat when tilted. */
export function caseUnderside(z: number): number {
  return CASE.topAbovePlate - CASE.frontHeight + (z - CASE_HALF.depth) * TAN;
}

/** Half-extents of the well the plate sits in. */
export function wellHalfExtents(): { hx: number; hz: number } {
  const capGap = (UNIT - KEYCAP.base) / 2;
  return {
    hx: FIELD.width / 2 - capGap + CASE.wellClearance,
    hz: FIELD.depth / 2 - capGap + CASE.wellClearance,
  };
}

/**
 * The blocker: the piece of the case that stands in the well between the right-hand modifiers and
 * the arrow keys, joined to the front wall. `x0..x1` across, and `back` is its rear face.
 */
export function blockerExtents(): { x0: number; x1: number; back: number } {
  const capGap = (UNIT - KEYCAP.base) / 2;
  const edge = capGap - CASE.wellClearance;
  return {
    x0: (BLOCKER.from - COLUMNS / 2) * UNIT - edge,
    x1: (BLOCKER.to - COLUMNS / 2) * UNIT + edge,
    back: FIELD.depth / 2 - UNIT - edge,
  };
}

/**
 * How the plate frame stands in the world: tilted back by the typing angle, then lifted so the
 * underside rests on the desk (y = 0).
 */
export const BOARD_POSE = {
  angle: ANGLE,
  lift: -caseUnderside(0) * Math.cos(ANGLE),
} as const;

/** Highest point above the desk, roughly: the back row's cap tops. Used for framing. */
export const BOARD_HEIGHT = BOARD_POSE.lift + CASE.topAbovePlate + CASE_HALF.depth * Math.sin(ANGLE) + 10;

/** A point in the plate frame, moved to the world. Writes x, y, z into `out` at `offset`. */
export function boardToWorld(x: number, y: number, z: number, out: number[] | Float32Array, offset: number): void {
  const cos = Math.cos(ANGLE);
  const sin = Math.sin(ANGLE);
  out[offset] = x;
  out[offset + 1] = y * cos - z * sin + BOARD_POSE.lift;
  out[offset + 2] = y * sin + z * cos;
}
