/**
 * How one switch works, as plain numbers. Everything the close-up draws and moves reads from here,
 * so the picture cannot disagree with itself. Lengths are millimetres; height 0 is the top of the
 * plate; `x` and `y` run across the switch from its middle.
 *
 * The working: the stem slides straight down against a spring. A leg on the stem's side holds a
 * thin gold blade away from a fixed gold contact. As the stem goes down the leg's slope lets the
 * blade lean in, and part-way down the blade touches the contact. That touch is the key press.
 */

/** How far the stem can go down, and how far down the contacts touch. */
export const TRAVEL = 3.6;
export const ACTUATE = 1.7;

/** Heights of the layers. */
export const Z = {
  baseTop: -11,
  boardBottom: -6.6,
  boardTop: -5,
  floorTop: -4,
  plateBottom: -1.5,
  plateTop: 0,
  rimTop: 1,
  shoulder: 2.4,
  roofBottom: 6,
  roofTop: 6.6,
  /** The stem's wide body, at rest: it stops against the roof. */
  bodyBottom: 2.6,
  bodyTop: 6,
  collarTop: 7.4,
  stemTop: 10.2,
} as const;

/** Half-widths, from the switch's middle. */
export const HALF = {
  base: 12.5,
  board: 10,
  plate: 10,
  /** The square hole in the plate, and the housing that fills it. */
  body: 7,
  rim: 7.8,
  lower: 7.4,
  upper: 6.9,
  /** The hole in the roof the stem comes up through. */
  hole: 2.5,
  stem: 2.9,
  collar: 2.3,
} as const;

export const WALL = 1;

/** The spring, round the middle of the switch, from the floor to the underside of the stem. */
export const SPRING = { radius: 2.45, turns: 6.5 } as const;

/** The leg on the stem's side: a flat nose at the bottom, then a slope back to the stem. */
export const LEG = {
  /** How far out the nose reaches. */
  nose: 4.6,
  /** Height of the flat of the nose. */
  flat: 0.4,
  /** Where on the leg the blade's knuckle rests when the key is up. */
  start: 0.15,
  height: 2,
  /** How far back from the cut it runs. */
  depth: 1.3,
} as const;

/** The moving blade: a foot on the floor, a long upright, a knuckle the leg pushes on, a tip. */
export const BLADE = {
  thick: 0.22,
  depth: 1,
  /** Where it bends from. */
  pivot: [5.2, -3.85] as const,
  /** Its middle line with the key up, as [x, height]. */
  line: [
    [4.3, -3.85],
    [5.2, -3.85],
    [5.2, 2.15],
    [4.71, Z.bodyBottom + LEG.start],
    [5, 3.5],
    [4.65, 5.3],
  ] as ReadonlyArray<readonly [number, number]>,
} as const;

/** The fixed contact: a post by the wall, an arm over the blade, a tab with a pad facing it. */
export const FIXED = {
  depth: 0.9,
  post: [5.5, 5.85] as const,
  armZ: [5.6, 5.85] as const,
  tab: [3.25, 3.5] as const,
  tabBottom: 4.8,
  /** The face the blade's tip lands on. */
  padX: 3.62,
  padZ: 5.22,
} as const;

/** The two legs under the switch, by their middles. */
export const PINS = { blade: 4.3, fixed: 5.675, half: 0.18, bottom: -8 } as const;

const knuckle = BLADE.line[3];
const tip = BLADE.line[5];
const KNUCKLE_ARM = knuckle[1] - BLADE.pivot[1];
/** How far the blade leans when its tip is on the pad, in millimetres across per millimetre up. */
const LEAN_SHUT = (tip[0] - BLADE.thick / 2 - FIXED.padX) / (tip[1] - BLADE.pivot[1]);
/** The slope is cut so the blade arrives on the pad exactly at the actuation point. */
const SLOPE = (LEAN_SHUT * KNUCKLE_ARM) / (LEG.start + ACTUATE - LEG.flat);

/** How far out the leg reaches, `up` millimetres above its bottom edge. */
export function legReach(up: number): number {
  return up <= LEG.flat ? LEG.nose : LEG.nose - (up - LEG.flat) * SLOPE;
}

/** The leg's outline as [x, height above its bottom edge]. */
export function legOutline(): Array<[number, number]> {
  return [
    [HALF.stem, 0],
    [LEG.nose, 0],
    [LEG.nose, LEG.flat],
    [legReach(LEG.height), LEG.height],
    [HALF.stem, LEG.height],
  ];
}

/** How far the blade leans in with the stem `depth` millimetres down. */
export function bladeLean(depth: number): number {
  const let_go = (LEG.nose - legReach(LEG.start + depth)) / KNUCKLE_ARM;
  return Math.min(Math.max(let_go, 0), LEAN_SHUT);
}

/** The blade's middle line at a lean. */
export function bladeLine(lean: number): Array<[number, number]> {
  return BLADE.line.map(([x, z]) => [x - lean * Math.max(z - BLADE.pivot[1], 0), z]);
}

/** The contacts are touching. */
export function touching(depth: number): boolean {
  return depth >= ACTUATE;
}

/** Where the blade's tip meets the pad. */
export const MEETING: readonly [number, number] = [FIXED.padX, FIXED.padZ];
