import { BufferAttribute, BufferGeometry, Path, Shape, ShapeGeometry } from 'three';
import { CASE, CAVITY, PCB, PLATE } from './dimensions';
import { blockerExtents, CASE_HALF, caseUnderside, wellHalfExtents } from './shape';

export { wellHalfExtents };

/**
 * The case, built in the plate's own frame: +y is square to the plate, +z is toward the typist,
 * and y = 0 is the plate's top surface. The top is flat in this frame; the underside is cut at the
 * typing angle so that it sits flat on the desk once the whole board is tilted.
 *
 * Surfaces are built as separate bands, so the chamfers keep crisp edges, and are sorted into
 * a blasted set and a polished set (the machined chamfers), one geometry each.
 */
export interface CaseGeometry {
  blasted: BufferGeometry;
  polished: BufferGeometry;
  underside: BufferGeometry;
  weight: BufferGeometry;
  /** Outer size seen from above. */
  halfWidth: number;
  halfDepth: number;
}

type Loop = Array<[x: number, z: number]>;

function roundedLoop(hx: number, hz: number, radius: number, segments: number): Loop {
  const r = Math.min(radius, hx, hz);
  const points: Loop = [];
  const centres: Array<[number, number, number]> = [
    [hx - r, hz - r, 0],
    [-(hx - r), hz - r, Math.PI / 2],
    [-(hx - r), -(hz - r), Math.PI],
    [hx - r, -(hz - r), Math.PI * 1.5],
  ];
  for (const [cx, cz, start] of centres) {
    for (let i = 0; i <= segments; i += 1) {
      const a = start + (i / segments) * (Math.PI / 2);
      points.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return points;
}

/**
 * The well's outline: a rounded rectangle with the blocker standing into it from the front wall.
 * `grow` moves every edge outward from the hollow (the lip of the well is the same outline, a
 * little larger), which makes the blocker that much smaller.
 */
function wellLoop(hx: number, hz: number, radius: number, segments: number, grow: number): Loop {
  const loop = roundedLoop(hx + grow, hz + grow, radius + grow, segments);
  const { x0, x1, back } = blockerExtents();
  // The front edge runs from the end of the first corner toward -x; the blocker's four corners go in there.
  loop.splice(
    segments + 1,
    0,
    [x1 - grow, hz + grow],
    [x1 - grow, back + grow],
    [x0 + grow, back + grow],
    [x0 + grow, hz + grow],
  );
  return loop;
}

/** A loop moved bodily. */
const shifted = (loop: Loop, dx: number, dz: number): Loop => loop.map(([x, z]) => [x + dx, z + dz]);

class Builder {
  private positions: number[] = [];
  private ao: number[] = [];
  private indices: number[] = [];

  /**
   * A strip between two loops with the same number of points. `towardCentre` says which way the
   * surface faces: the outside of the case faces away from the centre, the key well faces it.
   */
  band(a: Loop, ya: (z: number) => number, aoA: number, b: Loop, yb: (z: number) => number, aoB: number, towardCentre: boolean): void {
    const start = this.positions.length / 3;
    const n = a.length;
    for (const [x, z] of a) {
      this.positions.push(x, ya(z), z);
      this.ao.push(aoA);
    }
    for (const [x, z] of b) {
      this.positions.push(x, yb(z), z);
      this.ao.push(aoB);
    }
    // Work out the winding from the first quad so callers never have to think about it.
    const p0 = [a[0][0], ya(a[0][1]), a[0][1]];
    const p1 = [a[1][0], ya(a[1][1]), a[1][1]];
    const p2 = [b[0][0], yb(b[0][1]), b[0][1]];
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const nx = u[1] * v[2] - u[2] * v[1];
    const ny = u[2] * v[0] - u[0] * v[2];
    const nz = u[0] * v[1] - u[1] * v[0];
    // For a flat ring (no sideways component) fall back to "up is out".
    const radial = nx * p0[0] + nz * p0[2];
    const outward = Math.abs(radial) > 1e-6 ? radial > 0 : ny > 0;
    const flip = outward === towardCentre;

    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a0 = start + i;
      const a1 = start + j;
      const b0 = start + n + i;
      const b1 = start + n + j;
      if (flip) this.indices.push(a0, b0, a1, a1, b0, b1);
      else this.indices.push(a0, a1, b0, a1, b1, b0);
    }
  }

  /** A flat face from a shape, laid at height `y(z)`, facing up or down. */
  face(shape: Shape, y: (z: number) => number, up: boolean, ao: number): void {
    const flat = new ShapeGeometry(shape, 1);
    const start = this.positions.length / 3;
    const position = flat.attributes.position;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const z = position.getY(i);
      this.positions.push(x, y(z), z);
      this.ao.push(ao);
    }
    const index = flat.index!;
    // Decide the winding from the first triangle.
    const a = index.getX(0);
    const b = index.getX(1);
    const c = index.getX(2);
    const cross =
      (position.getY(b) - position.getY(a)) * (position.getX(c) - position.getX(a)) -
      (position.getX(b) - position.getX(a)) * (position.getY(c) - position.getY(a));
    const facesUp = cross > 0;
    for (let i = 0; i < index.count; i += 3) {
      const i0 = start + index.getX(i);
      const i1 = start + index.getX(i + 1);
      const i2 = start + index.getX(i + 2);
      if (facesUp === up) this.indices.push(i0, i1, i2);
      else this.indices.push(i0, i2, i1);
    }
    flat.dispose();
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('ao', new BufferAttribute(new Float32Array(this.ao), 1));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

function toShape(loop: Loop): Shape {
  const shape = new Shape();
  loop.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, z) : shape.lineTo(x, z)));
  shape.closePath();
  return shape;
}

function toPath(loop: Loop): Path {
  const path = new Path();
  loop.forEach(([x, z], i) => (i === 0 ? path.moveTo(x, z) : path.lineTo(x, z)));
  path.closePath();
  return path;
}

export function createCaseGeometry(): CaseGeometry {
  const halfWidth = CASE_HALF.width;
  const halfDepth = CASE_HALF.depth;
  const { hx: wellHx, hz: wellHz } = wellHalfExtents();

  const top = CASE.topAbovePlate;
  const flat = (y: number) => () => y;
  // The underside: `frontHeight` below the top at the front edge, dropping away toward the back.
  const under = caseUnderside;
  const underPlus = (offset: number) => (z: number) => under(z) + offset;

  const OUTER = 20;
  const outer = roundedLoop(halfWidth, halfDepth, CASE.cornerRadius, OUTER);
  const outerTopInset = roundedLoop(halfWidth - CASE.chamfer, halfDepth - CASE.chamfer, CASE.cornerRadius - CASE.chamfer, OUTER);
  const outerBottomInset = roundedLoop(
    halfWidth - CASE.bottomChamfer,
    halfDepth - CASE.bottomChamfer,
    CASE.cornerRadius - CASE.bottomChamfer,
    OUTER,
  );

  const WELL = 6;
  const well = wellLoop(wellHx, wellHz, CASE.wellCornerRadius, WELL, 0);
  const wellLip = wellLoop(wellHx, wellHz, CASE.wellCornerRadius, WELL, CASE.wellChamfer);

  const blasted = new Builder();
  const polished = new Builder();

  // Outer wall, slightly darker where it meets the desk.
  const wallMid = (z: number) => under(z) + 6;
  // The last millimetres above the desk are dark: the desk blocks the light there, and a bright
  // bottom edge makes the board look as if it floats (M1 review, finding 6).
  blasted.band(outer, underPlus(CASE.bottomChamfer), 0.5, outer, wallMid, 1, false);
  blasted.band(outer, wallMid, 1, outer, flat(top - CASE.chamfer), 1, false);
  blasted.band(outerBottomInset, under, 0.15, outer, underPlus(CASE.bottomChamfer), 0.5, false);

  // Top face with the well cut out.
  const topShape = toShape(outerTopInset);
  topShape.holes.push(toPath(wellLip));
  blasted.face(topShape, flat(top), true, 1);

  // Inside of the well, falling into shadow toward the plate.
  blasted.band(well, flat(top - CASE.wellChamfer), 0.7, well, flat(top - 3), 0.32, true);
  blasted.band(well, flat(top - 3), 0.32, well, flat(0), 0.1, true);

  // The hollow under the plate, where the circuit board and foam lie. Never seen with the board
  // together; it is the inside of the case once everything has been lifted out.
  // The blocker stops under the circuit board, which is notched to pass it; below that the hollow
  // is a plain rounded rectangle, and the case foam lies in it uncut.
  const blockerBottom = -(PLATE.toPcb + PCB.thickness) - 0.2;
  const hollow = roundedLoop(wellHx, wellHz, CASE.wellCornerRadius, WELL);
  const { x0, x1, back } = blockerExtents();
  const blockerFoot: Loop = [[x0, back], [x1, back], [x1, wellHz], [x0, wellHz]];
  blasted.band(well, flat(0), 0.1, well, flat(blockerBottom), 0.12, true);
  blasted.face(toShape(blockerFoot), flat(blockerBottom), false, 0.1);
  blasted.band(hollow, flat(blockerBottom), 0.12, hollow, flat(CAVITY.floor), 0.14, true);
  blasted.face(toShape(hollow), flat(CAVITY.floor), true, 0.22);

  // Machined chamfers: the outer top edge and the lip of the well.
  polished.band(outer, flat(top - CASE.chamfer), 1, outerTopInset, flat(top), 1, false);
  polished.band(wellLip, flat(top), 1, well, flat(top - CASE.wellChamfer), 0.8, true);

  const underside = new Builder();
  underside.face(toShape(outerBottomInset), under, false, 1);

  // The weight: a bar let into the underside across the back, standing 0.3 mm proud, as on the
  // real board (D-100). The accent is a slim bar of the same metal on the back wall, near the top.
  const weight = new Builder();
  const weightLoop = shifted(roundedLoop(halfWidth * 0.62, 11, 3, 8), 0, -halfDepth + 24);
  weight.face(toShape(weightLoop), underPlus(-0.3), false, 1);
  weight.band(weightLoop, under, 1, weightLoop, underPlus(-0.3), 1, false);
  const accent = { half: halfWidth * 0.6, top: top - 3, height: 4, proud: 0.4 };
  const accentLoop: Loop = [
    [accent.half, -halfDepth - accent.proud],
    [accent.half, -halfDepth + 0.5],
    [-accent.half, -halfDepth + 0.5],
    [-accent.half, -halfDepth - accent.proud],
  ];
  weight.band(accentLoop, flat(accent.top - accent.height), 1, accentLoop, flat(accent.top), 1, false);
  weight.face(toShape(accentLoop), flat(accent.top), true, 1);
  weight.face(toShape(accentLoop), flat(accent.top - accent.height), false, 1);

  return {
    blasted: blasted.build(),
    polished: polished.build(),
    underside: underside.build(),
    weight: weight.build(),
    halfWidth,
    halfDepth,
  };
}
