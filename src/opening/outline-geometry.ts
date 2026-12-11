import { CASE, KEYCAP, STACK } from '../keyboard/dimensions';
import { KEYS } from '../keyboard/layout';
import {
  boardToWorld,
  CAP_DETAIL,
  capBaseWidth,
  capTopArea,
  CASE_HALF,
  caseUnderside,
  wellHalfExtents,
} from '../keyboard/shape';

/**
 * The opening's technical drawing, as data: the strokes to draw and the plain solids that hide
 * the strokes behind them (as a draughtsman leaves out hidden lines). Built from the same numbers
 * as the real model (keyboard/shape.ts), in world millimetres, with no 3D library.
 *
 * Each stroke has a window on a 0..1 "pen" axis: it starts drawing when the pen reaches `from` and
 * is complete at `to`. The pen sweeps the board left to right, so windows follow x.
 *
 * Rounded shapes have no edge where a wall turns the corner, but a drawing still shows a line
 * there: the outline of the shape as seen from where you stand. Those lines depend on the view, so
 * every corner carries a fan of candidate lines, each with the directions its two neighbouring
 * faces point in. The shader draws a candidate only when one of those faces looks toward the
 * camera and the other away (outline-gl.ts).
 */
export interface OutlineGeometry {
  /** Per stroke: see STROKE_LAYOUT. */
  strokes: Float32Array;
  strokeCount: number;
  /** Triangles, three floats per corner. */
  blockers: Float32Array;
}

/** Where each value sits within one stroke's floats. */
export const STROKE_LAYOUT = { from: 0, to: 3, window: 6, weight: 8, faceA: 9, faceB: 12 } as const;
export const STROKE_FLOATS = 15;

/** Line weights, as multiples of the base width: the outer outline is drawn heavier than what is inside it. */
const HEAVY = 1.8;
const LIGHT = 1;

type Point = [x: number, y: number, z: number];

/** When the pen reaches the left edge of the first key, and how long one key takes, on the 0..1 axis. */
const KEYS_FROM = 0.06;
const KEYS_SPAN = 0.7;
const KEY_TAKES = 0.24;
/** The case is drawn first and slowest: it is the frame the keys land in. */
const CASE_TAKES = 0.62;

const CASE_CORNER_STEPS = 12;
const CAP_CORNER_STEPS = 3;

/** A rounded rectangle on the plate frame's xz plane, starting at the left edge and running clockwise from above. */
function roundedLoop(hx: number, hz: number, radius: number, steps: number): Array<[number, number]> {
  const r = Math.min(radius, hx, hz);
  const points: Array<[number, number]> = [];
  // Start in the middle of the left edge so both halves of the loop run left to right.
  const centres: Array<[number, number, number]> = [
    [-(hx - r), -(hz - r), Math.PI],
    [hx - r, -(hz - r), Math.PI * 1.5],
    [hx - r, hz - r, 0],
    [-(hx - r), hz - r, Math.PI / 2],
  ];
  points.push([-hx, 0]);
  for (const [cx, cz, start] of centres) {
    for (let i = 0; i <= steps; i += 1) {
      const a = start + (i / steps) * (Math.PI / 2);
      points.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return points;
}

const subtract = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function createOutlineGeometry(): OutlineGeometry {
  const strokes: number[] = [];
  const blockers: number[] = [];
  const scratch = [0, 0, 0];
  const origin = [0, 0, 0];
  boardToWorld(0, 0, 0, origin, 0);

  const world = (p: Point): Point => {
    boardToWorld(p[0], p[1], p[2], scratch, 0);
    return [scratch[0], scratch[1], scratch[2]];
  };
  /** A direction, not a place: turned with the board but not moved. */
  const worldDirection = (d: Point): Point => {
    const length = Math.hypot(d[0], d[1], d[2]) || 1;
    boardToWorld(d[0] / length, d[1] / length, d[2] / length, scratch, 0);
    return [scratch[0] - origin[0], scratch[1] - origin[1], scratch[2] - origin[2]];
  };

  const NO_FACE: Point = [0, 0, 0];
  const stroke = (a: Point, b: Point, from: number, to: number, weight: number, faceA = NO_FACE, faceB = NO_FACE) => {
    const wa = world(a);
    const wb = world(b);
    strokes.push(...wa, ...wb, from, to, weight, ...faceA, ...faceB);
  };

  /** A run of joined strokes, drawn end to end across the window by length. */
  const polyline = (points: Point[], from: number, to: number, weight: number) => {
    const lengths: number[] = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const length = Math.hypot(...subtract(points[i + 1], points[i]));
      lengths.push(length);
      total += length;
    }
    let done = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const start = from + ((to - from) * done) / total;
      done += lengths[i];
      const end = from + ((to - from) * done) / total;
      stroke(points[i], points[i + 1], start, end, weight);
    }
  };

  /** A closed loop drawn as two halves that both start at its first point and meet opposite. */
  const loop = (points: Point[], from: number, to: number, weight: number) => {
    const half = Math.floor(points.length / 2);
    polyline(points.slice(0, half + 1), from, to, weight);
    polyline([points[0], ...points.slice(half).reverse()], from, to, weight);
  };

  const triangle = (a: Point, b: Point, c: Point) => {
    for (const p of [a, b, c]) blockers.push(...world(p));
  };
  const quad = (a: Point, b: Point, c: Point, d: Point) => {
    triangle(a, b, c);
    triangle(a, c, d);
  };

  /**
   * The wall between two matching loops (an upper and a lower one), as candidate outline strokes:
   * one from each upper point to the lower point beneath it, drawn only where the wall turns away
   * from the viewer. `centre` is any point inside the loops, to tell outward from inward.
   */
  const wallOutline = (
    upper: Point[],
    lower: Point[],
    centre: Point,
    window: (point: Point) => [from: number, to: number],
    weight: number,
  ) => {
    const count = upper.length;
    // The direction each flat piece of wall faces, between point i and the next.
    const faces: Point[] = [];
    for (let i = 0; i < count; i += 1) {
      const j = (i + 1) % count;
      let normal = cross(subtract(lower[j], lower[i]), subtract(upper[i], lower[i]));
      const middle: Point = [
        (lower[i][0] + lower[j][0]) / 2 - centre[0],
        0,
        (lower[i][2] + lower[j][2]) / 2 - centre[2],
      ];
      if (dot(normal, middle) < 0) normal = [-normal[0], -normal[1], -normal[2]];
      faces.push(worldDirection(normal));
    }
    for (let i = 0; i < count; i += 1) {
      const before = faces[(i + count - 1) % count];
      const after = faces[i];
      // Where both neighbours face the same way the wall is flat: no outline can fall here.
      if (dot(before, after) > 0.9999) continue;
      const [from, to] = window(upper[i]);
      stroke(upper[i], lower[i], from, to, weight, before, after);
    }
  };

  // ---- The case ----
  const top = CASE.topAbovePlate;
  const outerFlat = roundedLoop(CASE_HALF.width, CASE_HALF.depth, CASE.cornerRadius, CASE_CORNER_STEPS);
  const well = wellHalfExtents();
  const wellFlat = roundedLoop(well.hx, well.hz, CASE.wellCornerRadius, CASE_CORNER_STEPS);

  const outerTop = outerFlat.map(([x, z]): Point => [x, top, z]);
  const outerBottom = outerFlat.map(([x, z]): Point => [x, caseUnderside(z), z]);
  const wellTop = wellFlat.map(([x, z]): Point => [x, top, z]);
  const wellFloor = wellFlat.map(([x, z]): Point => [x, 0, z]);

  loop(outerTop, 0, CASE_TAKES, HEAVY);
  loop(outerBottom, 0.04, CASE_TAKES + 0.04, HEAVY);
  loop(wellTop, 0.03, CASE_TAKES, LIGHT);
  // The upright lines that close the outline where the wall rounds each corner. Each is drawn as
  // the pen passes it.
  const caseAlong = (point: Point) => ((point[0] + CASE_HALF.width) / (2 * CASE_HALF.width)) * CASE_TAKES;
  wallOutline(outerTop, outerBottom, [0, 0, 0], (p) => [caseAlong(p), caseAlong(p) + 0.08], HEAVY);

  // Solids: the outer wall, the top face between the edge and the well, the well's wall and floor.
  const count = outerFlat.length;
  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count;
    quad(outerTop[i], outerTop[j], outerBottom[j], outerBottom[i]);
    quad(outerTop[i], outerTop[j], wellTop[j], wellTop[i]);
    quad(wellTop[i], wellTop[j], wellFloor[j], wellFloor[i]);
  }
  quad([-well.hx, 0, -well.hz], [well.hx, 0, -well.hz], [well.hx, 0, well.hz], [-well.hx, 0, well.hz]);

  // ---- The keycaps: each a tapered block with rounded corners ----
  const fieldLeft = KEYS[0].cx - capBaseWidth(KEYS[0].w) / 2;
  let fieldRight = fieldLeft;
  for (const key of KEYS) fieldRight = Math.max(fieldRight, key.cx + capBaseWidth(key.w) / 2);

  for (const key of KEYS) {
    const profile = Math.min(key.row, 3);
    const height = KEYCAP.cherryRowHeights[profile];
    const tilt = Math.tan((KEYCAP.cherryRowTilts[profile] * Math.PI) / 180);
    const bx = capBaseWidth(key.w) / 2;
    const bz = KEYCAP.base / 2;
    const area = capTopArea(key.w);
    const y0 = STACK.capBottom;

    const base = roundedLoop(bx, bz, CAP_DETAIL.baseCornerRadius, CAP_CORNER_STEPS).map(
      ([x, z]): Point => [key.cx + x, y0, key.cz + z],
    );
    const face = roundedLoop(area.halfWidth, area.halfDepth, CAP_DETAIL.topCornerRadius, CAP_CORNER_STEPS).map(
      ([x, z]): Point => [key.cx + x, y0 + height + z * tilt, key.cz + area.centreZ + z],
    );

    // The pen reaches a key when it reaches the key's left edge. Rows start a touch apart, back
    // row first, so a column of keys is not drawn as one block.
    const along = (key.cx - bx - fieldLeft) / (fieldRight - fieldLeft);
    const from = KEYS_FROM + along * KEYS_SPAN + key.row * 0.008;
    const to = from + KEY_TAKES;
    const mid = from + KEY_TAKES * 0.55;

    // Top face first, then the walls' outline drops to the base, and the base closes.
    loop(face, from, mid, LIGHT);
    wallOutline(face, base, [key.cx, 0, key.cz], () => [mid, mid + (to - mid) * 0.5], LIGHT);
    loop(base, mid, to, LIGHT);

    const points = face.length;
    const centre: Point = [key.cx, y0 + height, key.cz + area.centreZ];
    for (let i = 0; i < points; i += 1) {
      const j = (i + 1) % points;
      triangle(centre, face[i], face[j]);
      quad(face[i], face[j], base[j], base[i]);
    }
  }

  return {
    strokes: new Float32Array(strokes),
    strokeCount: strokes.length / STROKE_FLOATS,
    blockers: new Float32Array(blockers),
  };
}
