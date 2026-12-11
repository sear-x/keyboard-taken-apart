import { Mesh, Shape, Vector2, type BufferGeometry, type Path } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blockerNotch, blockNotches, frontNotches, keyHoles, STABILISED } from './cutouts';
import { CASE_FOAM, PCB, PE_FOAM, PLATE, PLATE_FOAM, STABILISER, UNIT } from './dimensions';
import { FIELD, KEYS, ROWS } from './layout';
import { createFoamMaterial } from './materials';
import { bandOutline, createSheetGeometry, notchedOutline, polygonHole, rectHole, roundHole } from './sheet';

/**
 * The three foams of the real board (DECISIONS.md D-100), each cut as its maker's drawing shows.
 * Thicknesses are not published and are assumed; see dimensions.ts.
 */

/** Plate foam: dark foam directly under the plate, with the plate's outline and openings half a millimetre tighter. */
export function createPlateFoam(): Mesh {
  const hx = PLATE.halfWidth;
  const hz = PLATE.halfDepth;
  const blocks = blockNotches(hz);
  const outline = notchedOutline({
    hx,
    hz,
    cornerRadius: PLATE.cornerRadius,
    back: blocks.back,
    front: [...frontNotches(PLATE_FOAM.cutout, hz), ...blocks.front],
  });
  const holes = [
    ...keyHoles(PLATE_FOAM.cutout),
    ...PLATE.standoffs.map(([x, z]) => roundHole(x, z, PLATE_FOAM.standoffHole)),
    ...PLATE.posts.map(([x, z, radius]) => roundHole(x, z, radius)),
  ];
  const mesh = new Mesh(
    createSheetGeometry(outline, holes, PLATE_FOAM.thickness, hx, hz),
    createFoamMaterial({ colour: 0x23262d, cells: 1.8, depth: 0.9, name: 'plate foam' }),
  );
  mesh.position.y = -PLATE.thickness;
  mesh.name = 'plate foam';
  return mesh;
}

/**
 * The thin white sheet laid on the circuit board. Each switch's five pins pass through their own
 * small holes in it; the stabilisers stand in slots.
 *
 * It has over three hundred holes, and cutting them all from one outline held the page for long
 * enough to be felt. So it is cut one row of keys at a time: a list of short steps to run in order
 * with a pause between. The last one returns the finished sheet; the others return nothing.
 */
export function thinSheetSteps(): Array<() => Mesh | null> {
  const hx = PE_FOAM.halfWidth;
  const hz = PE_FOAM.halfDepth;
  const strips: BufferGeometry[] = [];
  const { housing } = STABILISER;

  const strip = (row: number) => (): null => {
    const blocks = blockNotches(hz);
    const outline = notchedOutline({ hx, hz, cornerRadius: 1, back: blocks.back, front: [blockerNotch(hz), ...blocks.front] });
    // Rows meet half-way between their keys; the first and last strips run on to the sheet's edges.
    const back = row === 0 ? -hz - 1 : -FIELD.depth / 2 + row * UNIT;
    const front = row === ROWS - 1 ? hz + 1 : -FIELD.depth / 2 + (row + 1) * UNIT;
    const holes: Path[] = [];
    for (const key of KEYS) {
      if (key.row !== row) continue;
      holes.push(roundHole(key.cx, key.cz, PE_FOAM.postHole));
      for (const [x, z] of PCB.pins) holes.push(roundHole(key.cx + x, key.cz + z, PE_FOAM.legHole));
      for (const [x, z] of PCB.pegs) holes.push(roundHole(key.cx + x, key.cz + z, PE_FOAM.pegHole));
    }
    for (const { key, spacing } of STABILISED) {
      if (key.row !== row) continue;
      for (const side of [-1, 1]) {
        const x = key.cx + side * spacing;
        // Room for the post and, in front of it, the end of the wire that joins the pair.
        holes.push(rectHole(x - housing.width / 2 - 0.5, key.cz - 6.2, x + housing.width / 2 + 0.5, key.cz + 9));
      }
    }
    strips.push(createSheetGeometry(bandOutline(outline, back, front), holes, PE_FOAM.thickness, hx, hz));
    return null;
  };

  const finish = (): Mesh => {
    const geometry = mergeGeometries(strips);
    for (const part of strips) part.dispose();
    const mesh = new Mesh(geometry, createFoamMaterial({ colour: 0xe7e1d3, cells: 2.2, depth: 0.35, name: 'thin foam sheet' }));
    mesh.position.y = -PLATE.toPcb + PE_FOAM.thickness;
    mesh.name = 'thin foam sheet';
    return mesh;
  };

  return [...Array.from({ length: ROWS }, (_, row) => strip(row)), finish];
}

const overlaps = (a: readonly number[], b: readonly number[], margin: number) =>
  a[0] < b[2] + margin && a[2] > b[0] - margin && a[1] < b[3] + margin && a[3] > b[1] - margin;

/**
 * Case foam: lies on the floor of the case. It stops short of the back wall, has a window under
 * each hot-swap socket of the three middle rows, and is cut away for the cable from the USB board
 * and round the posts.
 */
export function createCaseFoam(): Mesh {
  const { halfWidth, back, front, cornerRadius, window, cable, corner, round } = CASE_FOAM;
  // Its front edge is slotted for what stands on the case floor there: the blocker and the ledges
  // under the two front mounting blocks. Uncut, it ran straight through all three.
  const middle = (back + front) / 2;
  const centred = notchedOutline({
    hx: halfWidth,
    hz: (front - back) / 2,
    cornerRadius,
    front: [blockerNotch(front), ...blockNotches(front).front],
  });
  const outline = new Shape(centred.getPoints(3).map((point) => new Vector2(point.x, point.y + middle)));

  // The cable's opening is a T: a bar along the back and a stem toward the middle.
  const [bx0, bz0, bx1, bz1] = cable.bar;
  const [sx0, , sx1, sz1] = cable.stem;
  const holes: Path[] = [
    polygonHole([
      [bx0, bz0], [bx1, bz0], [bx1, bz1], [sx1, bz1], [sx1, sz1], [sx0, sz1], [sx0, bz1], [bx0, bz1],
    ]),
    rectHole(corner[0], corner[1], corner[2], corner[3]),
    ...round.map(([x, z, radius]) => roundHole(x, z, radius)),
  ];

  // A window under each socket, except where one of the larger openings already is.
  const taken = [cable.bar, cable.stem, corner, ...round.map(([x, z, r]) => [x - r, z - r, x + r, z + r])];
  for (const key of KEYS) {
    if (key.row < 1 || key.row > 3) continue;
    const x = key.cx + PCB.socket.x;
    const rect = [x - window.width / 2, key.cz - window.behind, x + window.width / 2, key.cz + window.inFront];
    if (taken.some((other) => overlaps(rect, other, 1))) continue;
    holes.push(rectHole(rect[0], rect[1], rect[2], rect[3]));
  }

  const mesh = new Mesh(
    createSheetGeometry(outline, holes, CASE_FOAM.thickness, halfWidth, front),
    createFoamMaterial({ colour: 0x2a2e36, cells: 1.0, depth: 1.2, name: 'case foam' }),
  );
  mesh.position.y = -(PLATE.toPcb + PCB.thickness + CASE_FOAM.gap);
  mesh.name = 'case foam';
  return mesh;
}
