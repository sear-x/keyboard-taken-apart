import { ExtrudeGeometry, Path, Shape, Vector2, type BufferGeometry } from 'three';

/** A point seen from above: x across, z toward the typist. */
export type Point = readonly [x: number, z: number];

/** A slot cut in from the back or front edge of a sheet. */
export interface Notch {
  x0: number;
  x1: number;
  depth: number;
}

export interface OutlineOptions {
  /** Half-extents seen from above, millimetres. */
  hx: number;
  hz: number;
  cornerRadius: number;
  /** Slots open to the back edge (-z) and to the front edge (+z). They must not overlap or reach a corner. */
  back?: readonly Notch[];
  front?: readonly Notch[];
}

/** A rounded rectangle with square slots cut in from its back and front edges. */
export function notchedOutline({ hx, hz, cornerRadius, back = [], front = [] }: OutlineOptions): Shape {
  const r = Math.min(cornerRadius, hx, hz);
  const shape = new Shape();
  shape.moveTo(-hx + r, -hz);
  for (const { x0, x1, depth } of [...back].sort((a, b) => a.x0 - b.x0)) {
    shape.lineTo(x0, -hz);
    shape.lineTo(x0, -hz + depth);
    shape.lineTo(x1, -hz + depth);
    shape.lineTo(x1, -hz);
  }
  shape.lineTo(hx - r, -hz);
  shape.absarc(hx - r, -hz + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hx, hz - r);
  shape.absarc(hx - r, hz - r, r, 0, Math.PI / 2, false);
  for (const { x0, x1, depth } of [...front].sort((a, b) => b.x0 - a.x0)) {
    shape.lineTo(x1, hz);
    shape.lineTo(x1, hz - depth);
    shape.lineTo(x0, hz - depth);
    shape.lineTo(x0, hz);
  }
  shape.lineTo(-hx + r, hz);
  shape.absarc(-hx + r, hz - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hx, -hz + r);
  shape.absarc(-hx + r, -hz + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** A plain rounded rectangle between two corners. */
export function rectOutline(x0: number, z0: number, x1: number, z1: number, cornerRadius: number): Shape {
  const r = cornerRadius;
  const shape = new Shape();
  shape.moveTo(x0 + r, z0);
  shape.lineTo(x1 - r, z0);
  shape.absarc(x1 - r, z0 + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x1, z1 - r);
  shape.absarc(x1 - r, z1 - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x0 + r, z1);
  shape.absarc(x0 + r, z1 - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x0, z0 + r);
  shape.absarc(x0 + r, z0 + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** A closed hole through a sheet, from its corner points in order. */
export function polygonHole(points: readonly Point[]): Path {
  const path = new Path();
  points.forEach(([x, z], i) => (i === 0 ? path.moveTo(x, z) : path.lineTo(x, z)));
  path.closePath();
  return path;
}

export function rectHole(x0: number, z0: number, x1: number, z1: number): Path {
  return polygonHole([
    [x0, z0],
    [x0, z1],
    [x1, z1],
    [x1, z0],
  ]);
}

export function roundHole(x: number, z: number, radius: number): Path {
  const path = new Path();
  path.absarc(x, z, radius, 0, Math.PI * 2, true);
  return path;
}

/**
 * A flat sheet lying in the plate's frame, top surface at y = 0 and underside at y = -thickness.
 * The plate, the circuit board and the three foams are all this.
 *
 * Texture coordinates run 0..1 across `hx` by `hz` seen from above, with the back edge at the top
 * of the picture, so a picture drawn from the key layout lands where the keys are.
 */
export function createSheetGeometry(
  outline: Shape,
  holes: readonly Path[],
  thickness: number,
  hx: number,
  hz: number,
): BufferGeometry {
  outline.holes.push(...holes);
  const geometry = new ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false, curveSegments: 3 });
  // Drawn in x and y and pushed out along z; turned so the drawing's y becomes depth and the
  // thickness hangs below y = 0.
  geometry.rotateX(Math.PI / 2);

  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i += 1) {
    uv.setXY(i, (position.getX(i) + hx) / (2 * hx), (hz - position.getZ(i)) / (2 * hz));
  }
  return geometry;
}

/**
 * The part of an outline between two depths, `z0` (toward the back) and `z1`, as an outline of
 * its own. A sheet with hundreds of holes takes long enough to cut that it is felt as a stall;
 * cut as a few strips, each with only its own holes, it is several short pieces of work instead
 * (M4 round, item 15). Curves are flattened first, as the cutting would do anyway.
 */
export function bandOutline(outline: Shape, z0: number, z1: number): Shape {
  let points = outline.getPoints(3).map((point): Point => [point.x, point.y]);
  for (const [limit, keepAbove] of [[z0, true], [z1, false]] as const) {
    const inside = (point: Point) => (keepAbove ? point[1] >= limit : point[1] <= limit);
    const cut: Point[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const from = points[i];
      const to = points[(i + 1) % points.length];
      if (inside(from)) cut.push(from);
      if (inside(from) !== inside(to)) {
        const along = (limit - from[1]) / (to[1] - from[1]);
        cut.push([from[0] + (to[0] - from[0]) * along, limit]);
      }
    }
    points = cut;
  }
  return new Shape(points.map(([x, z]) => new Vector2(x, z)));
}
