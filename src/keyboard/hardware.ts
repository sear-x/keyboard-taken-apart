import type { BufferGeometry } from 'three';
import { block, frustum, post, well, wire } from './blocks';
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
  stabiliserStem: 0x73777d,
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
  const { housing, stem } = STABILISER;
  const c = HARDWARE_COLOURS;
  const radius = STABILISER.wire / 2;
  /** The wide foot of a housing, up to just under the plate; a narrower chimney carries on through it. */
  const foot = PLATE.toPcb - PLATE.thickness - 0.4;
  const wall = 0.7;
  const chimney = { width: housing.width - 0.4, depth: housing.depth - 4.4, height: housing.height - foot };
  /** The foot runs from here to here, front to back, about the key's centre line. */
  const back = 0.8 - housing.depth / 2;
  const front = 0.8 + housing.depth / 2;
  /** The wire's long bar lies along the front of the pair, held in a clip on each foot. */
  const barZ = 5.6;
  const barY = top + radius + 0.5;
  /** Behind this the foot is solid; in front of it are two cheeks with a slot between for the wire's end. */
  const cheeksFrom = 2.4;
  const cheeksTo = barZ - radius - 0.1;
  const cheek = (housing.width - 2 * radius - 0.9) / 2;
  // At rest the stem's body stands only a little proud of the chimney; the cross is the tall part.
  const stemBase = top + housing.height - 0.6;
  const proud = 1.8;
  const crossBase = stemBase + proud;
  const cross = { reach: 4, thick: 1.25, height: stem.height + 2.6 - proud, tip: 0.35 };

  for (const { key, spacing } of STABILISED) {
    for (const side of [-1, 1]) {
      const x = key.cx + side * spacing;
      const z = key.cz;
      const cheekX = (s: number) => x + s * (housing.width / 2 - cheek / 2);
      plastic.push(
        // The foot: moulded, so its sides lean in a little. Solid at the back, two cheeks in front.
        frustum(
          [housing.width, cheeksFrom - back],
          [housing.width - 0.3, cheeksFrom - back - 0.15],
          foot,
          x,
          top,
          z + (back + cheeksFrom) / 2,
          c.stabiliserHousing,
        ),
        ...[-1, 1].flatMap((s) => [
          frustum([cheek, cheeksTo - cheeksFrom], [cheek - 0.15, cheeksTo - cheeksFrom], foot, cheekX(s), top, z + (cheeksFrom + cheeksTo) / 2, c.stabiliserHousing),
          // The clip: a lower jaw the bar rests on and a hook that snaps over it.
          block(cheek, barY - radius - top, front - cheeksTo, cheekX(s), top, z + (cheeksTo + front) / 2, c.stabiliserHousing),
          frustum([cheek, 1.1], [cheek, 0.6], 0.8, cheekX(s), barY + radius, z + cheeksTo + 0.55, c.stabiliserHousing),
        ]),
        // The slot between the cheeks is dark: it opens into the hollow the stem slides in.
        block(housing.width - 2 * cheek, 0.1, cheeksTo - cheeksFrom, x, top, z + (cheeksFrom + cheeksTo) / 2, c.hollow),
        // The chimney is open at the top: four walls round the hole the stem slides in.
        ...[-1, 1].flatMap((s) => [
          block(wall, chimney.height, chimney.depth, x + (s * (chimney.width - wall)) / 2, top + foot, z, c.stabiliserHousing),
          block(chimney.width - 2 * wall, chimney.height, wall, x, top + foot, z + (s * (chimney.depth - wall)) / 2, c.stabiliserHousing),
          // The catch on each side that snaps under the plate's edge on a plate-mounted one; moulded on all the same.
          frustum([0.01, 2.6], [0.35, 2.6], 1.1, x + s * (chimney.width / 2 + 0.1), top + foot + 0.5, z, c.stabiliserHousing),
        ]),
        well(chimney.width - 2 * wall, chimney.height, chimney.depth - 2 * wall, x, top + foot, z, c.hollow),
        // The stem, standing out of the chimney with its top edge broken, and the cross the keycap pushes onto.
        block(stem.width, proud - 0.5, stem.depth, x, stemBase, z, c.stabiliserStem),
        frustum([stem.width, stem.depth], [stem.width - 0.9, stem.depth - 0.9], 0.5, x, crossBase - 0.5, z, c.stabiliserStem),
        ...[
          [cross.reach, cross.thick],
          [cross.thick, cross.reach],
        ].flatMap(([width, depth]) => [
          block(width, cross.height - cross.tip, depth, x, crossBase, z, c.stabiliserStem),
          frustum([width, depth], [width - 0.5, depth - 0.5], cross.tip, x, crossBase + cross.height - cross.tip, z, c.stabiliserStem),
        ]),
      );
      // Screwed on from under the circuit board, with a washer.
      metal.push(post(2.1, 0.3, x, under - 0.3, z - 3.4, c.darkSteel, 12), ...screwHead(1.6, 1.1, x, under - 0.3, z - 3.4, true));
    }
    // The wire: one round bar along the front, each end turned back through the slot and up into its stem.
    const inStem = [top + foot - radius - 0.3, key.cz + cheeksFrom - 0.6] as const;
    metal.push(
      wire(
        [
          [key.cx - spacing, inStem[0], inStem[1]],
          [key.cx - spacing, barY, key.cz + barZ],
          [key.cx + spacing, barY, key.cz + barZ],
          [key.cx + spacing, inStem[0], inStem[1]],
        ],
        radius,
        1.5,
        c.steel,
      ),
    );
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
