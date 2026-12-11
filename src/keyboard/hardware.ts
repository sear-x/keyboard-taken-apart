import type { BufferGeometry } from 'three';
import { block, post, well } from './blocks';
import { STABILISED } from './cutouts';
import { PCB, PLATE, STABILISER } from './dimensions';
import { CASE_HALF, caseUnderside } from './shape';

/**
 * The small parts that hold the board together, as the real board's build guide lists them
 * (DECISIONS.md D-132; owner's testing after M4, item 5):
 *
 *  - stabilisers under the four long keys: screwed to the circuit board from underneath, each a
 *    pair of housings with a sliding stem and a steel wire joining the two stems;
 *  - four small flat-head screws through the plate into the standoffs on the circuit board;
 *  - two larger screws, each with a rubber washer above and below the circuit board, that hold
 *    the plate-and-board assembly to the two posts in the case;
 *  - three screws that hold the weight into the underside.
 *
 * Shapes only, as lists to be merged into the layer each belongs to. Millimetres, plate's frame.
 */
export const HARDWARE_COLOURS = {
  stabiliserHousing: 0x2c2e32,
  stabiliserStem: 0x8f9297,
  hollow: 0x0d0d0f,
  steel: 0xb9bcc0,
  darkSteel: 0x5c5f63,
  rubber: 0x1a1a1c,
} as const;

/** A screw head seen from its driving end: a round head with a dark hex socket. Base at `y`, pointing up or down. */
function screwHead(radius: number, height: number, x: number, y: number, z: number, down = false): BufferGeometry[] {
  const socket = 0.06;
  return [
    post(radius, height, x, down ? y - height : y, z, HARDWARE_COLOURS.steel, 12),
    post(radius * 0.45, socket, x, down ? y - height - socket : y + height, z, HARDWARE_COLOURS.hollow, 6),
  ];
}

/** The stabilisers, standing on the circuit board's top surface (`top`), and their screws under it (`under`). */
export function stabiliserParts(top: number, under: number): { plastic: BufferGeometry[]; metal: BufferGeometry[] } {
  const plastic: BufferGeometry[] = [];
  const metal: BufferGeometry[] = [];
  const { housing, stem, wire } = STABILISER;
  const c = HARDWARE_COLOURS;
  /** The wide foot of a housing, up to just under the plate; a narrower chimney carries on through it. */
  const foot = PLATE.toPcb - PLATE.thickness - 0.4;
  const chimney = { width: housing.width - 1, depth: housing.depth - 4.4 };
  const wireZ = 6.1;
  const wireY = top + 1.3;

  for (const { key, spacing } of STABILISED) {
    for (const side of [-1, 1]) {
      const x = key.cx + side * spacing;
      const z = key.cz;
      plastic.push(
        block(housing.width, foot, housing.depth, x, top, z + 0.8, c.stabiliserHousing),
        // The chimney is open at the top: four walls round the hole the stem slides in.
        ...[-1, 1].flatMap((s) => [
          block(0.7, housing.height - foot, chimney.depth, x + (s * (chimney.width - 0.7)) / 2, top + foot, z, c.stabiliserHousing),
          block(chimney.width - 1.4, housing.height - foot, 0.7, x, top + foot, z + (s * (chimney.depth - 0.7)) / 2, c.stabiliserHousing),
        ]),
        well(chimney.width - 1.4, housing.height - foot, chimney.depth - 1.4, x, top + foot, z, c.hollow),
        // The stem, standing out of the chimney, with the cross the keycap pushes onto.
        block(stem.width, stem.height, stem.depth, x, top + housing.height - 0.6, z, c.stabiliserStem),
        block(3.9, 2.6, 1.2, x, top + housing.height - 0.6 + stem.height, z, c.stabiliserStem),
        block(1.2, 2.6, 3.9, x, top + housing.height - 0.6 + stem.height, z, c.stabiliserStem),
      );
      // The wire's end turns up the front of the foot and back into the stem.
      const bend = x + side * (housing.width / 2 - wire / 2 - 0.3);
      metal.push(
        block(wire, foot - 1.3 + wire, wire, bend, wireY, z + wireZ, c.steel),
        block(wire, wire, wireZ - chimney.depth / 2 + wire / 2, bend, top + foot, z + (wireZ + chimney.depth / 2) / 2 + wire / 4, c.steel),
      );
      // Screwed on from under the circuit board, with a washer.
      metal.push(post(2.1, 0.3, x, under - 0.3, z - 3.4, c.darkSteel, 12), ...screwHead(1.6, 1.1, x, under - 0.3, z - 3.4, true));
    }
    // The wire: along the front, from one housing's outer side to the other's.
    const reach = spacing * 2 + housing.width - 0.6;
    metal.push(block(reach, wire, wire, key.cx, wireY, key.cz + wireZ, c.steel));
  }
  return { plastic, metal };
}

/** On the circuit board: the two large screws with their rubber washers, where the case's posts are. */
export function postScrews(top: number, under: number): { plastic: BufferGeometry[]; metal: BufferGeometry[] } {
  const plastic: BufferGeometry[] = [];
  const metal: BufferGeometry[] = [];
  for (const [x, z] of PLATE.posts) {
    plastic.push(post(3.1, 1, x, top, z, HARDWARE_COLOURS.rubber, 16), post(3.1, 0.3, x, under - 0.3, z, HARDWARE_COLOURS.rubber, 16));
    metal.push(...screwHead(2.6, 2.4, x, top + 1, z));
  }
  return { plastic, metal };
}

/** On the plate: the four flat-head screws into the standoffs, flush but for a sliver. */
export function plateScrews(): BufferGeometry[] {
  return PLATE.standoffs.flatMap(([x, z]) => screwHead(1.9, 0.18, x, 0, z));
}

/** Under the case: the three screws that hold the weight in. */
export function weightScrews(): BufferGeometry[] {
  const z = -CASE_HALF.depth + 24;
  const reach = CASE_HALF.width * 0.62 - 14;
  return [-reach, 0, reach].flatMap((x) => screwHead(2.2, 0.25, x, caseUnderside(z) - 0.3, z, true));
}

export const PCB_TOP = -PLATE.toPcb;
export const PCB_UNDER = PCB_TOP - PCB.thickness;
