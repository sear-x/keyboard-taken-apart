import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Shape } from 'three';
import { merge, paint } from './blocks';
import { PCB, PLATE, STACK, SWITCH } from './dimensions';
import { loft, point, rod, round, slab } from './loft';

/**
 * The shapes of one switch's parts, modelled on the board's own: a Kailh linear switch (the
 * "Periwinkle"), nylon housings and a slippery plastic stem. Millimetres; y = 0 is the plate's
 * top, +z is toward the typist. Every shape is painted white: its colour is its material's
 * (switch-looks.ts).
 *
 *  - bottom housing: a cup. Its lip rests on the plate, its body fills the plate's square hole,
 *    a tube in the middle guides the stem, and a post and two pegs locate it in the circuit board;
 *  - top housing: the lid, sloping in to a collar round the opening the stem slides in, with a
 *    slot at the front for a light and a latch on either side that snaps over the bottom;
 *  - stem: the slider the keycap pushes onto, a pole that runs in the tube, and two legs at the
 *    back that hold the contact leaf away until the key goes down;
 *  - spring: a coil round the tube, between the floor of the cup and the stem;
 *  - contacts: a fixed strip of metal, and behind it a springy leaf that wants to lean on it.
 *    Each ends in a leg that goes down into the socket.
 *
 * `corner` is how finely round things are made: coarse for the 67 on the board, fine for the one
 * seen close (inside/).
 */
const WHITE = 0xffffff;
/** Painted on a part, this darkens its material's colour there: an opening or a seam. */
const SHADOW = 0x4a4a4a;

const TOP = STACK.housingTop;
const UNDER = -PLATE.toPcb;
/** The floor inside the cup, where the spring stands. */
const FLOOR = UNDER + 1.1;
/** Where the two housings meet. */
const SEAM = 2.6;
/** The underside of the lid, inside. */
const CEILING = 3;
const SLIDER = { width: 7, depth: 5.4, top: TOP + 0.3, bottom: 2.3, cross: 3.6 } as const;
const MOUTH = { width: 7.4, depth: 5.8 } as const;
const COIL = { radius: 2.35, wire: 0.42, turns: 6.5 } as const;
const LEGS = { x: 2.4, width: 1, depth: 3.3, sheet: 0.25 } as const;

/**
 * How the contacts work, as numbers. The leaf stands behind the fixed strip and leans toward it,
 * but two ears at its top rest on the noses of the stem's legs, which hold it back. As the stem
 * goes down the noses pass below the ears, a slope follows, and the leaf comes forward along it
 * until the bump on its middle meets the fixed strip.
 */
export const CONTACT = {
  /** The leaf's sheet, held back, and where it is fixed and bends. */
  leafZ: PCB.pins[1][1],
  hinge: FLOOR + 0.5,
  /** Height of the ears' middle, and how far they reach forward of the sheet. */
  ear: 0.4,
  earReach: 0.75,
  /** The leg's nose stays flat this far above the ears' middle, then slopes away this much over this height. */
  flat: 1.2,
  slope: { height: 1.2, back: 0.75 },
  /** Millimetres the ears come forward before the bump meets the fixed strip. */
  gap: 0.5,
  /** Height of the bump on the leaf, and how far it stands off the sheet. */
  bump: -0.8,
  bumpProud: 0.15,
  sheet: 0.18,
} as const;

/** The spring's length with the key up: from the cup's floor to the underside of the stem. */
export const SPRING_REST = SLIDER.bottom - FLOOR;
export const SPRING_BASE = FLOOR;

/** How far forward the leaf's ears have come with the stem `depth` millimetres down. */
export function leafForward(depth: number): number {
  const along = (depth - CONTACT.flat) / CONTACT.slope.height;
  return Math.min(Math.max(along * CONTACT.slope.back, 0), CONTACT.gap);
}

/** The leaf's lean about its hinge, radians, for that. */
export function leafLean(depth: number): number {
  return Math.atan2(leafForward(depth), CONTACT.ear - CONTACT.hinge);
}

/** The depth at which the contacts meet. */
export const ACTUATION = CONTACT.flat + (CONTACT.gap / CONTACT.slope.back) * CONTACT.slope.height;

/** A flat sheet cut to `outline` (x, y), `thick` millimetres through, its middle on z = 0. */
function sheet(outline: ReadonlyArray<readonly [number, number]>, thick: number): BufferGeometry {
  const shape = new Shape();
  outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
  geometry.translate(0, 0, -thick / 2);
  return geometry;
}

const white = (parts: BufferGeometry[]): BufferGeometry => merge(parts.map((part) => (part.getAttribute('color') ? part : paint(part, WHITE))));

export function bottomHousingShape(corner = 3): BufferGeometry {
  const lip = SWITCH.footprint;
  const hole = PLATE.cutout - 0.1;
  return white([
    loft(
      [
        point(UNDER),
        { w: 12.4, d: 12.4, y: UNDER, r: 1 },
        { w: 12.9, d: 12.9, y: -PLATE.thickness, r: 1 },
        { w: hole, d: hole, y: -PLATE.thickness, r: 0.6 },
        { w: hole, d: hole, y: 0, r: 0.6 },
        { w: lip, d: lip, y: 0, r: 0.8 },
        { w: lip, d: lip, y: 0.9, r: 0.8 },
        { w: 14.6, d: 14.6, y: 0.9, r: 0.9 },
        { w: 14, d: 14, y: SEAM, r: 0.9 },
        { w: 12.4, d: 12.4, y: SEAM, r: 0.5 },
        { w: 12.4, d: 12.4, y: FLOOR, r: 0.5 },
        point(FLOOR),
      ],
      corner,
    ),
    // The tube the stem's pole runs in.
    loft([round(1.9, FLOOR), round(1.9, 0), round(1.25, 0), round(1.25, FLOOR)], corner),
    rod(1.95, UNDER - 3, UNDER, 0, 0, 0.3, corner),
    ...PCB.pegs.map(([x, z]) => rod(0.85, UNDER - 3, UNDER, x, z, 0.2, corner)),
    // The catches that spring out under the plate and hold the switch in it.
    ...[-1, 1].map((side) => slab(0.5, 3.2, -PLATE.thickness - 0.9, -PLATE.thickness - 0.05, 0.1, side * (hole / 2 + 0.12), 0, 0.08, 1)),
  ]);
}

export function topHousingShape(corner = 3): BufferGeometry {
  return white([
    loft(
      [
        { w: 13, d: 13, y: SEAM, r: 0.5 },
        { w: 13.8, d: 13.8, y: SEAM, r: 0.9 },
        { w: 13.8, d: 13.8, y: 3.3, r: 0.9 },
        { w: 11.7, d: 11.3, y: TOP - 0.3, r: 1.2, soft: true },
        { w: 11.2, d: 10.8, y: TOP, r: 1.1, soft: true },
        { w: 8.8, d: 7.2, y: TOP, r: 0.7 },
        { w: 8.8, d: 7.2, y: TOP + 0.35, r: 0.7 },
        { w: MOUTH.width, d: MOUTH.depth, y: TOP + 0.35, r: 0.5 },
        { w: MOUTH.width, d: MOUTH.depth, y: CEILING, r: 0.5 },
        { w: 13, d: 13, y: CEILING, r: 0.5 },
        { w: 13, d: 13, y: SEAM, r: 0.5 },
      ],
      corner,
    ),
    // The slot for a light, in the lid in front of the stem: painted dark, so it reads as an opening.
    paint(slab(4.4, 1.3, TOP - 0.04, TOP + 0.03, 0.6, 0, 4.5, 0.01, corner), SHADOW),
    // The line where the two housings meet.
    paint(slab(13.86, 13.86, SEAM - 0.08, SEAM + 0.1, 0.92, 0, 0, 0.02, corner), SHADOW),
    // A latch on either side, reaching down over the bottom housing.
    ...[-1, 1].map((side) => slab(0.5, 5.4, 0.95, 3.2, 0.15, side * 7.2, 0, 0.1, 1)),
  ]);
}

export function stemShape(corner = 3): BufferGeometry {
  const back = -SLIDER.depth / 2;
  const nose = CONTACT.leafZ + CONTACT.earReach;
  const recess = nose + CONTACT.slope.back;
  const flatTop = CONTACT.ear + CONTACT.flat;
  // One leg, seen from the side: (z, y). The nose is its lowest, rearmost part.
  const leg: Array<[number, number]> = [
    [back - 0.05, CEILING],
    [recess, CEILING],
    [recess, flatTop + CONTACT.slope.height],
    [nose, flatTop],
    [nose, 0.3],
    [nose + 0.28, 0],
    [back - 0.05, 0],
  ];
  return white([
    slab(SLIDER.width, SLIDER.depth, SLIDER.bottom, SLIDER.top, 0.5, 0, 0, 0.25, corner),
    // The wings that stop under the lid and keep the stem in.
    slab(9, 3.4, SLIDER.bottom, CEILING, 0.2, 0, 0, 0.08, 1),
    slab(5.8, 1.1, SLIDER.bottom, CEILING, 0.1, 0, back - 0.5, 0.05, 1),
    // The cross the keycap pushes onto.
    slab(4.1, 1.2, SLIDER.top - 0.1, SLIDER.top + SLIDER.cross, 0.12, 0, 0, 0.12, 1),
    slab(1.2, 4.1, SLIDER.top - 0.1, SLIDER.top + SLIDER.cross, 0.12, 0, 0, 0.12, 1),
    rod(0.95, SLIDER.bottom - 3.3, SLIDER.bottom, 0, 0, 0.3, corner),
    ...[-1, 1].map((side) => {
      const shape = sheet(leg, LEGS.width);
      // Drawn in (z, y); stood up to run front to back.
      shape.rotateY(-Math.PI / 2);
      shape.translate(side * LEGS.x, 0, 0);
      return shape;
    }),
  ]);
}

/** The fixed contact: an upright strip, a run under the cup's floor, and a leg. */
export function fixedContactShape(): BufferGeometry {
  const [x, z] = PCB.pins[0];
  const at = CONTACT.leafZ + CONTACT.sheet / 2 + CONTACT.bumpProud + (CONTACT.gap * (CONTACT.bump - CONTACT.hinge)) / (CONTACT.ear - CONTACT.hinge) + CONTACT.sheet / 2;
  const under = [FLOOR - 0.3, FLOOR - 0.1] as const;
  return white([
    slab(1.7, CONTACT.sheet, FLOOR - 0.2, 0.3, 0.05, 0, at, 0.04, 1),
    slab(Math.abs(x) + 0.7, 0.7, under[0], under[1], 0.05, x / 2, at, 0.04, 1),
    slab(0.7, Math.abs(at - z) + 0.7, under[0], under[1], 0.05, x, (at + z) / 2, 0.04, 1),
    slab(0.9, LEGS.sheet, UNDER - LEGS.depth, under[1], 0.05, x, z, 0.06, 1),
  ]);
}

/** The leaf's foot, which does not move: where it is held in the floor, and its leg. */
export function leafFootShape(): BufferGeometry {
  const [x, z] = PCB.pins[1];
  return white([
    slab(6.8, CONTACT.sheet, FLOOR - 0.3, CONTACT.hinge + 0.05, 0.05, 0, CONTACT.leafZ, 0.04, 1),
    slab(0.9, LEGS.sheet, UNDER - LEGS.depth, FLOOR - 0.1, 0.05, x, z, 0.06, 1),
  ]);
}

/**
 * The part of the leaf that moves, drawn about its hinge: the hinge is at the origin and the
 * sheet stands up from it. Two arms carry the ears; the tongue between them carries the bump.
 */
export function leafShape(): BufferGeometry {
  const ear = CONTACT.ear - CONTACT.hinge;
  const bump = CONTACT.bump - CONTACT.hinge;
  const outline: Array<[number, number]> = [
    [-3.4, 0],
    [3.4, 0],
    [3.4, ear + 0.5],
    [1.85, ear + 0.5],
    [1.85, 1],
    [0.8, 1],
    [0.8, bump + 0.5],
    [-0.8, bump + 0.5],
    [-0.8, 1],
    [-1.85, 1],
    [-1.85, ear + 0.5],
    [-3.4, ear + 0.5],
  ];
  const reach = CONTACT.earReach - CONTACT.sheet / 2;
  return white([
    sheet(outline, CONTACT.sheet),
    ...[-1, 1].map((side) => slab(1.3, reach, ear - 0.35, ear + 0.35, 0.1, side * 2.55, CONTACT.sheet / 2 + reach / 2, 0.06, 1)),
    slab(0.7, CONTACT.bumpProud, bump - 0.3, bump + 0.3, 0.07, 0, CONTACT.sheet / 2 + CONTACT.bumpProud / 2, 0.05, 2),
  ]);
}

/** Both contacts as one shape, the leaf held back: for the switches on the board, where nothing in them is seen moving. */
export function contactsShape(): BufferGeometry {
  const leaf = leafShape();
  leaf.translate(0, CONTACT.hinge, CONTACT.leafZ);
  return merge([fixedContactShape(), leafFootShape(), leaf]);
}

export interface Coil {
  shape: BufferGeometry;
  /** Squeeze or stretch it to stand `height` millimetres tall. */
  setHeight(height: number): void;
}

/**
 * A spring standing on y = 0, wound from round wire. Its end turns lie flat, as a real spring's
 * are ground to. `setHeight` moves the turns closer without flattening the wire.
 */
export function createCoil(height: number, along = 14, around = 6): Coil {
  const { radius, wire, turns } = COIL;
  const steps = Math.round(turns * along);
  const count = (steps + 1) * around;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const index: number[] = [];
  for (let step = 0; step < steps; step += 1) {
    for (let side = 0; side < around; side += 1) {
      const a = step * around + side;
      const b = step * around + ((side + 1) % around);
      index.push(a, a + around, b, b, a + around, b + around);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(position, 3));
  shape.setAttribute('normal', new BufferAttribute(normal, 3));
  shape.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2));
  shape.setIndex(index);
  paint(shape, WHITE);

  /** Share of the height reached a share `t` of the way along the wire: flat for the first and last turn. */
  const dead = 0.9 / turns;
  const rise = (t: number): number => Math.min(Math.max((t - dead) / (1 - 2 * dead), 0), 1);
  const setHeight = (tall: number): void => {
    const r = wire / 2;
    const span = Math.max(tall - wire, wire);
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const angle = t * turns * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const y = r + span * rise(t);
      // The wire's direction here, to stand its round section square to it.
      const climb = t > dead && t < 1 - dead ? span / (1 - 2 * dead) / (turns * Math.PI * 2 * radius) : 0;
      const length = Math.hypot(1, climb);
      const tx = -sin / length;
      const ty = climb / length;
      const tz = cos / length;
      // Across the wire: straight out from the spring's middle, and square to both.
      const bx = ty * sin;
      const by = tz * cos - tx * sin;
      const bz = -ty * cos;
      for (let side = 0; side < around; side += 1) {
        const turn = (side / around) * Math.PI * 2;
        const c = Math.cos(turn);
        const s = Math.sin(turn);
        const nx = c * cos + s * bx;
        const ny = s * by;
        const nz = c * sin + s * bz;
        const at = (step * around + side) * 3;
        position[at] = radius * cos + r * nx;
        position[at + 1] = y + r * ny;
        position[at + 2] = radius * sin + r * nz;
        normal[at] = nx;
        normal[at + 1] = ny;
        normal[at + 2] = nz;
      }
    }
    shape.attributes.position.needsUpdate = true;
    shape.attributes.normal.needsUpdate = true;
  };
  setHeight(height);
  return { shape, setHeight };
}

/** The spring at its length with the key up, standing on y = 0: on the board it is squashed by scaling. */
export function springShape(): BufferGeometry {
  return createCoil(SPRING_REST, 10, 5).shape;
}

/** Heights the close-up needs to place words and the camera by. */
export const SWITCH_HEIGHTS = { top: TOP, seam: SEAM, floor: FLOOR, under: UNDER, stemTop: SLIDER.top + SLIDER.cross, stemBottom: SLIDER.bottom } as const;
