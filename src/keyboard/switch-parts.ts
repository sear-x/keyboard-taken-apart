import { Curve, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import { block, merge, paint, post, taper, taperWalls, well } from './blocks';
import { PCB, PLATE, STACK, SWITCH } from './dimensions';

/**
 * The shapes of one switch's parts, as on a real MX-style switch (DECISIONS.md D-101, D-131).
 * Millimetres; y = 0 is the plate's top. Every shape is painted white: its colour is its
 * material's (switch-looks.ts), so each part can be recoloured or made clear on its own.
 *
 *  - bottom housing: the flange that rests on the plate, the body that sits in the plate's
 *    opening, the centre post and two pegs that locate it in the circuit board;
 *  - top housing: the tapered cover with a raised lip round the opening the stem slides in, and
 *    the four hooks that snap it over the bottom housing (the seam between the two is the step
 *    under the hooks);
 *  - stem: the slider the keycap pushes onto, with the two feet that press the contact leaf;
 *  - spring: a coil round the centre post, between the floor of the bottom housing and the stem;
 *  - contacts: the gold leaf that the stem's foot lets spring against a fixed contact, and the
 *    two legs they end in, which go down into the socket.
 */
const WHITE = 0xffffff;
/** Painted on a part, this darkens its material's colour there: an opening or a seam. */
const SHADOW = 0x4a4a4a;
const LIGHT = { width: 4.6, depth: 1.5 } as const;
const FLANGE = { width: SWITCH.footprint, height: 0.9 } as const;
const LOWER = { base: 14.6, top: 14, height: 1.7 } as const;
const HOOK = { width: 2.6, height: 2.2, proud: 0.5, apart: 3.9 } as const;
const UPPER = { base: 13.8, top: 11.4 } as const;
/** The opening in the top of the housing that the stem slides in: across, and front to back. */
const MOUTH = { width: 7.6, depth: 6, lip: 0.35, lipWidth: 0.8, depthInside: 4.6 } as const;
const STEM = { width: 7.2, depth: 5.6, proud: 0.3, height: 4.6, arm: 4.1, armWidth: 1.2, cross: 3.6 } as const;
const BODY = { width: PLATE.cutout - 0.1, bottom: 12.4, shoulder: 12.9 } as const;
const PIN = { post: 1.95, peg: 0.85, depth: 3, leg: { width: 0.9, thickness: 0.25, depth: 3.3 } } as const;
const SPRING = { radius: 2.35, wire: 0.42, turns: 7 } as const;

const TOP = STACK.housingTop;
const UNDER = -PLATE.toPcb;
const SEAM = FLANGE.height + LOWER.height;
const SLIDER_TOP = TOP + STEM.proud;
/** The floor inside the bottom housing, where the spring stands. */
const FLOOR = UNDER + 1.1;
/** The spring's length with the key up: from that floor to the underside of the stem. */
export const SPRING_REST = SLIDER_TOP - STEM.height - FLOOR;
export const SPRING_BASE = FLOOR;

export function bottomHousingShape(): BufferGeometry {
  return merge([
    block(FLANGE.width, FLANGE.height, FLANGE.width, 0, 0, 0, WHITE),
    taper(LOWER.base, LOWER.top, LOWER.height, 0, FLANGE.height, 0, WHITE),
    // Through the plate at full width, then drawn in a little down to the circuit board.
    block(BODY.width, PLATE.thickness, BODY.width, 0, -PLATE.thickness, 0, WHITE),
    taper(BODY.bottom, BODY.shoulder, PLATE.toPcb - PLATE.thickness, 0, UNDER, 0, WHITE),
    post(PIN.post, PIN.depth, 0, UNDER - PIN.depth, 0, WHITE, 10),
    ...PCB.pegs.map(([x, z]) => post(PIN.peg, PIN.depth, x, UNDER - PIN.depth, z, WHITE, 8)),
  ]);
}

export function topHousingShape(): BufferGeometry {
  const rim = (UPPER.top - MOUTH.width) / 2;
  const rimDepth = (UPPER.top - MOUTH.depth) / 2;
  const lid = 0.5;
  return merge([
    taperWalls(UPPER.base, UPPER.top, TOP - SEAM, 0, SEAM, 0, WHITE),
    // The flat top, as a frame round the opening, with its raised lip.
    ...[-1, 1].flatMap((side) => [
      block(rim, lid, UPPER.top, (side * (MOUTH.width + rim)) / 2, TOP - lid, 0, WHITE),
      block(MOUTH.width, lid, rimDepth, 0, TOP - lid, (side * (MOUTH.depth + rimDepth)) / 2, WHITE),
      block(MOUTH.lipWidth, MOUTH.lip, MOUTH.depth + 2 * MOUTH.lipWidth, (side * (MOUTH.width + MOUTH.lipWidth)) / 2, TOP, 0, WHITE),
      block(MOUTH.width, MOUTH.lip, MOUTH.lipWidth, 0, TOP, (side * (MOUTH.depth + MOUTH.lipWidth)) / 2, WHITE),
    ]),
    well(MOUTH.width, MOUTH.depthInside, MOUTH.depth, 0, TOP - MOUTH.depthInside, 0, WHITE),
    // The slot for a light, in the lid in front of the stem: painted dark, so it reads as an opening.
    block(LIGHT.width, 0.06, LIGHT.depth, 0, TOP - 0.02, (MOUTH.depth + rimDepth) / 2 + 0.25, SHADOW),
    // The seam where the two housings meet: a thin dark line all round, as on the real part.
    block(UPPER.base + 0.06, 0.22, UPPER.base + 0.06, 0, SEAM, 0, SHADOW),
    // Four hooks, two on each side, reaching down over the bottom housing.
    ...[-1, 1].flatMap((side) =>
      [-1, 1].map((end) =>
        block(HOOK.proud * 2, HOOK.height, HOOK.width, (side * LOWER.top) / 2, SEAM - HOOK.height + 0.5, end * HOOK.apart, WHITE),
      ),
    ),
  ]);
}

export function stemShape(): BufferGeometry {
  return merge([
    block(STEM.width, STEM.height, STEM.depth, 0, SLIDER_TOP - STEM.height, 0, WHITE),
    block(STEM.arm, STEM.cross, STEM.armWidth, 0, SLIDER_TOP, 0, WHITE),
    block(STEM.armWidth, STEM.cross, STEM.arm, 0, SLIDER_TOP, 0, WHITE),
    // The two feet on the contact side that hold the leaf away until the key goes down.
    ...[-1, 1].map((side) => block(1.1, 2.6, 1.3, side * 2.4, SLIDER_TOP - STEM.height - 1.2, -STEM.depth / 2 - 0.5, WHITE)),
  ]);
}

class Coil extends Curve<Vector3> {
  constructor(
    private readonly radius: number,
    private readonly height: number,
    private readonly turns: number,
  ) {
    super();
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    const angle = t * this.turns * Math.PI * 2;
    return target.set(Math.cos(angle) * this.radius, t * this.height, Math.sin(angle) * this.radius);
  }
}

/** The spring at its length with the key up, standing on y = 0: it is squashed by scaling. */
export function springShape(): BufferGeometry {
  const coil = new TubeGeometry(new Coil(SPRING.radius, SPRING_REST, SPRING.turns), SPRING.turns * 10, SPRING.wire / 2, 4, false);
  const shape = coil.toNonIndexed();
  coil.dispose();
  return paint(shape, WHITE);
}

export function contactsShape(): BufferGeometry {
  const { leg } = PIN;
  const [a, b] = PCB.pins;
  return merge([
    ...PCB.pins.map(([x, z]) => block(leg.width, leg.depth, leg.thickness, x, UNDER - leg.depth, z, WHITE)),
    // The fixed contact: an upright plate above the first leg.
    block(3.2, 4.6, 0.2, a[0], UNDER + 0.9, -4.9, WHITE),
    // The leaf: a wider plate above the second leg, with the two tongues the stem's feet hold back.
    block(6.4, 4.2, 0.2, b[0] - 1.6, UNDER + 0.9, -4.35, WHITE),
    ...[-1, 1].map((side) => block(0.9, 2.8, 0.2, side * 2.4, UNDER + 5.1, -3.95, WHITE)),
  ]);
}
