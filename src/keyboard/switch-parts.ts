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
 * Shaped from the owner's photos of the real switch, from every side:
 *
 *  - bottom housing: a cup. Its lip rests on the plate and its straight body fills the plate's
 *    square hole. Front and back, two springy clips in a recess catch under the plate; each side
 *    has a window with a hook in it. A tube in the middle guides the stem, and a post and two
 *    pegs locate it in the circuit board;
 *  - top housing: the lid. A short skirt stands on the lip, the sides slope in to a flat top with
 *    a small post at each corner and a raised square collar round the opening the stem slides in,
 *    and a window at the back over the contacts. A frame on each side reaches down into the
 *    bottom housing's window, where the hook catches it;
 *  - stem: a square box with a round socket and a cross in it that the keycap pushes onto, a pole
 *    that runs in the tube, and two legs at the back that hold the contact leaf away until the
 *    key goes down;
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
/** Lighter: a shallow recess moulded into a face, a little in shade. */
const RECESS = 0xc4c4c4;

const TOP = STACK.housingTop;
const UNDER = -PLATE.toPcb;
/** The floor inside the cup, where the spring stands. */
const FLOOR = UNDER + 1.1;
/** The top of the lip that rests on the plate: the top housing's skirt stands on it. */
const LIP = 0.9;
/** The top of the bottom housing's wall, inside the top housing. */
const SEAM = 2.6;
/** The bottom housing below its lip: it fills the plate's square hole. */
const HOLE = PLATE.cutout - 0.1;
/** The underside of the lid, inside. */
const CEILING = 3;
/** The stem's box. `socket` is the radius of the round socket in its top. */
const SLIDER = { width: 6.2, depth: 6.2, top: TOP + 0.3, bottom: 2.3, cross: 3.6, socket: 2.75 } as const;
const MOUTH = { width: 6.7, depth: 6.7 } as const;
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
  const face = HOLE / 2;
  return white([
    loft(
      [
        point(UNDER),
        { w: HOLE - 0.6, d: HOLE - 0.6, y: UNDER, r: 0.8 },
        { w: HOLE, d: HOLE, y: UNDER + 0.5, r: 0.8 },
        // Straight up through the plate's hole...
        { w: HOLE, d: HOLE, y: 0, r: 0.8 },
        // ...to the lip that rests on the plate...
        { w: lip, d: lip, y: 0, r: 0.8 },
        { w: lip, d: lip, y: LIP, r: 0.8 },
        // ...and a wall above it, hidden under the top housing's skirt.
        { w: 13, d: 13, y: LIP, r: 0.6 },
        { w: 13, d: 13, y: SEAM, r: 0.6 },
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
    // Each side: the window the top housing's frame comes down in, and the hook in it that catches the frame.
    ...[-1, 1].flatMap((side) => [
      paint(slab(0.06, 7.4, -4.3, -0.25, 0.05, side * (face + 0.02), 0, 0.01, 1), RECESS),
      slab(0.16, 2.6, -2.9, -1.1, 0.05, side * (face + 0.07), 0, 0.04, 1),
    ]),
    // Front and back: two springy clips in a recess, their barbs standing out under the plate to hold the switch in it.
    ...[-1, 1].flatMap((end) => [
      paint(slab(6.4, 0.06, -4.3, -0.25, 0.05, 0, end * (face + 0.02), 0.01, 1), RECESS),
      ...[-1, 1].flatMap((x) => [
        slab(1.3, 0.16, -4, -1.6, 0.05, x * 1.5, end * (face + 0.07), 0.04, 1),
        slab(1.3, 0.5, -2.3, -1.6, 0.08, x * 1.5, end * (face + 0.25), 0.06, 1),
      ]),
    ]),
  ]);
}

export function topHousingShape(corner = 3): BufferGeometry {
  const skirt = 14.6;
  const inside = 13.4;
  const plateau = 5.8;
  const collar = 8.2;
  const face = HOLE / 2 + 0.07;
  return white([
    loft(
      [
        { w: inside, d: inside, y: LIP, r: 0.5 },
        // A short straight skirt standing on the lip, then the sides slope in to a flat top...
        { w: skirt, d: skirt, y: LIP, r: 0.7 },
        { w: skirt, d: skirt, y: 1.9, r: 0.7 },
        { w: 10.6, d: 10.2, y: plateau - 0.2, r: 1.1 },
        { w: 10.2, d: 9.8, y: plateau, r: 1 },
        // ...with a raised square collar in its middle round the opening the stem slides in.
        { w: collar, d: collar, y: plateau, r: 0.6 },
        { w: collar, d: collar, y: TOP, r: 0.6 },
        { w: MOUTH.width, d: MOUTH.depth, y: TOP, r: 0.4 },
        { w: MOUTH.width, d: MOUTH.depth, y: CEILING, r: 0.4 },
        { w: inside, d: inside, y: CEILING, r: 0.5 },
        { w: inside, d: inside, y: LIP, r: 0.5 },
      ],
      corner,
    ),
    // A small post at each corner of the flat top.
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => slab(0.8, 0.8, plateau - 0.05, plateau + 0.35, 0.15, sx * 4.3, sz * 4.1, 0.08, 1))),
    // The window at the back, over the contacts: painted dark, so it reads as an opening.
    paint(slab(4.4, 0.6, plateau - 0.04, plateau + 0.03, 0.25, 0, -4.45, 0.01, corner), SHADOW),
    // Each side: a frame that reaches down into the bottom housing's window, where its hook catches it.
    ...[-1, 1].flatMap((side) => [
      ...[-1, 1].map((end) => slab(0.14, 1, -3.9, LIP - 0.05, 0.05, side * face, end * 2.9, 0.04, 1)),
      slab(0.14, 6.8, -3.9, -3.3, 0.05, side * face, 0, 0.04, 1),
    ]),
  ]);
}

export function stemShape(corner = 3): BufferGeometry {
  const back = -SLIDER.depth / 2;
  const nose = CONTACT.leafZ + CONTACT.earReach;
  const recess = nose + CONTACT.slope.back;
  const flatTop = CONTACT.ear + CONTACT.flat;
  const top = SLIDER.top + SLIDER.cross;
  const floor = SLIDER.top - 0.1;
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
    // The box: a square column with a round socket in its top, for the keycap's round stem.
    loft(
      [
        point(SLIDER.bottom),
        { w: SLIDER.width - 0.5, d: SLIDER.depth - 0.5, y: SLIDER.bottom, r: 0.3 },
        { w: SLIDER.width, d: SLIDER.depth, y: SLIDER.bottom + 0.25, r: 0.5 },
        { w: SLIDER.width, d: SLIDER.depth, y: top - 0.2, r: 0.5 },
        { w: SLIDER.width - 0.3, d: SLIDER.depth - 0.3, y: top, r: 0.4 },
        round(SLIDER.socket, top),
        round(SLIDER.socket, floor),
        point(floor),
      ],
      corner,
    ),
    // The wings that stop under the lid and keep the stem in.
    slab(9, 3.4, SLIDER.bottom, CEILING, 0.2, 0, 0, 0.08, 1),
    slab(5.8, 1.1, SLIDER.bottom, CEILING, 0.1, 0, back - 0.5, 0.05, 1),
    // The cross in the socket, which the keycap pushes onto.
    slab(4.1, 1.2, floor - 0.05, top, 0.12, 0, 0, 0.12, 1),
    slab(1.2, 4.1, floor - 0.05, top, 0.12, 0, 0, 0.12, 1),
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
