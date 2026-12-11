/**
 * Real-world numbers the model is built from, in millimetres unless noted. One scene unit = 1 mm.
 *
 * The board is modelled on one real 65% keyboard and the switch on one real switch; which ones,
 * where each number comes from, and which numbers had to be assumed, are in DECISIONS.md D-099 to
 * D-101. Keycap numbers are from research/keyboard_research.md.
 */

/** Key pitch: centre of one 1u key to the next. */
export const UNIT = 19.05;

/** The plate, measured from its maker's drawing. Centred on the key field. */
export const PLATE = {
  halfWidth: 151.67,
  halfDepth: 46.91,
  cornerRadius: 1.4,
  /** The drawing is flat; 1.5 mm is the usual thickness for an aluminium plate. */
  thickness: 1.5,
  cutout: 14,
  /** Plate top surface to circuit board top surface (the switch standard). */
  toPcb: 5,
  /**
   * The six slots in the plate's edges where the screws into the soft mounting blocks pass: four
   * along the back, two along the front. `x` from the plate's centre.
   */
  mountSlots: { width: 2.5, depth: 3.95, back: [-133.35, -57.15, 57.15, 133.35], front: [-127.82, 114.3] },
  /** Holes for the four small screws that join plate and circuit board: [x, z] from the centre. */
  standoffs: [[-133.35, -29.1], [-127.39, 38.1], [108.07, -25.35], [109.64, 13.05]],
  standoffHole: 1.1,
  /**
   * Two larger round holes, [x, z, radius]. The case foam has a matching hole under the first, so
   * they are read as the places where a post stands up from the floor of the case (D-100).
   */
  posts: [[-126.02, -26.25, 3.6], [110.73, 25.52, 3.75]],
  /**
   * Front-row openings that differ from a plain square, so that one plate takes several layouts:
   * [width, offset of the opening's centre from the key's centre].
   */
  wide: {
    ControlLeft: [16.38, 1.19],
    MetaLeft: [16.38, 1.19],
    AltLeft: [16.38, 1.19],
    Fn: [16.43, -1.16],
    Space: [25.91, 5.96],
  } as Record<string, readonly [number, number]>,
  /** This key's opening is so near the front edge that it is cut open to it. */
  openToFront: 'AltRight',
  /** The slot for the case's blocker: this much clear either side and behind (assumed). */
  blockerClearance: 1.2,
} as const;

/** The gap the case fills between the right-hand modifier keys and the arrow keys, in key units from the left. */
export const BLOCKER = { from: 12.5, to: 13 } as const;

/**
 * A stabiliser: the two sliding posts and the wire that keep a long key level. On this board they
 * are screwed to the circuit board and stand up through cut-outs in the plate.
 */
export const STABILISER = {
  /** Post centres either side of the switch, by key width in units. */
  spacing: { short: 11.94, space: 50 },
  /**
   * The plate's opening for a stabilised key is one wide slot through the switch, widened by a tab
   * behind and in front of each post. The number row has no rear tab: there is no room before the
   * plate's edge. The exact inner outline is simplified to the drawing's overall size.
   */
  tab: { inner: 3.5, back: 2.95, front: 2.69 },
  /** The opening reaches this far beyond each post's centre. */
  reach: 4.75,
  /** The slots open to the plate's front edge under the space bar's posts: [x0, x1] from the plate's centre. */
  spaceSlots: [[-75.18, -62.92], [24.62, 32.44]],
  /** They run from the front edge to this far behind the front row's centre line. */
  spaceSlotPastRow: 8.87,
  /** The posts themselves, standing on the circuit board. */
  housing: { width: 6.6, depth: 12.4, height: 7.2 },
  stem: { width: 4.4, depth: 6, height: 3.6 },
  wire: 1.2,
} as const;

/** The real switch (D-101). `nominal` is the maker's rating; the rest is as measured by a test lab. */
export const SWITCH = {
  footprint: 15.6,
  /** Where the contacts close. */
  preTravel: 2.1,
  /** Where the stem hits the bottom of the housing. */
  totalTravel: 3.9,
  nominal: { preTravel: 2.0, preTravelTolerance: 0.6, totalTravelMax: 4.0, operatingForce: 55, operatingForceTolerance: 5 },
  /** Force in gram-force at actuation and at the bottom. The force at the very top is not published. */
  force: { actuation: 55, bottom: 61 },
  springLength: 20,
  pins: 5,
} as const;

export const KEYCAP = {
  base: 18.16,
  wall: 1.5,
  /** Cherry profile top face of a 1u key. */
  top: { width: 11.85, depth: 14.64 },
  dishDepth: 0.65,
  /**
   * Cherry profile, top row first. Heights and forward tilts in degrees.
   * These are the KeyV2 author's approximations, not factory drawings.
   */
  cherryRowHeights: [9.8, 7.45, 6.55, 7.35],
  cherryRowTilts: [0, 2.5, 5, 11.5],
} as const;

export const CASE = {
  /** Height of the case at the front edge, without keycaps. */
  /** 317 x 112 mm outside, 19.5 mm high at the front, 5.8 degrees: the real board's published numbers. */
  frontHeight: 19.5,
  typingAngleDeg: 5.8,
  chamfer: 1.3,
  /** Metal between the 16 x 5 unit key field and the outer edge: (317 - 304.8) / 2 and (112 - 95.25) / 2. */
  bezel: { side: 6.1, frontAndBack: 8.375 },
  /** Outer corner radius seen from above. */
  cornerRadius: 9,
  /** Gap between the outermost keycaps and the wall of the well they sit in. */
  wellClearance: 0.6,
  wellCornerRadius: 1.6,
  /** Small machined break on the inner edge of the well. */
  wellChamfer: 0.35,
  /** Case top surface above the plate top surface. Hides the bottom edge of the caps. */
  topAbovePlate: 7.6,
  bottomChamfer: 1.4,
} as const;

/**
 * The layers under the plate, top to bottom (D-100). Heights are below the plate's top surface.
 * Outlines are from the maker's drawings except the circuit board's, which is not published.
 */
export const PLATE_FOAM = {
  /** Same outline as the plate; a 13 mm square per switch. */
  cutout: 13,
  standoffHole: 2.2,
  /** Assumed: with the thin sheet below, it fills the 3.5 mm between plate and circuit board. */
  thickness: 3,
} as const;

export const PE_FOAM = {
  halfWidth: 149.87,
  halfDepth: 45.47,
  /** Assumed. */
  thickness: 0.5,
  /**
   * Holes per switch: the centre post, the two metal legs, the two plastic pegs. The drawing has
   * holes of these sizes but its counts do not tell which is which, so all five pins get one.
   */
  postHole: 2,
  legHole: 1.4,
  pegHole: 0.9,
} as const;

export const PCB = {
  /** Assumed: 1 mm inside the plate's outline all round. */
  halfWidth: PLATE.halfWidth - 1,
  halfDepth: PLATE.halfDepth - 1,
  thickness: 1.6,
  /** A switch's two metal legs, from its centre (+z is toward the typist). */
  pins: [
    [-3.81, -2.54],
    [2.54, -5.08],
  ],
  /** The two plastic locating pegs either side of the centre post. */
  pegs: [
    [-5.08, 0],
    [5.08, 0],
  ],
  /** A hot-swap socket under each switch: the standard part. `x` is its middle, between the two legs. */
  socket: { height: 1.8, x: -0.65 },
} as const;

export const CASE_FOAM = {
  halfWidth: 150.63,
  /** It stops short of the back wall, where the USB board sits. */
  back: -35.1,
  front: 46.3,
  cornerRadius: 1.5,
  /** Assumed. */
  thickness: 2.5,
  /** Clear space between the circuit board's underside and the foam (assumed). */
  gap: 0.4,
  /** The window under each socket of the three middle rows: width, and its reach behind and in front of the key's centre. */
  window: { width: 17, behind: 10.9, inFront: 1.6 },
  /** The T-shaped opening for the USB board's cable and its plug on the circuit board: [x0, z0, x1, z1] bar, then stem. */
  cable: { bar: [-27.64, -30.1, 8.47, -17.6], stem: [-22.84, -17.6, -5.84, 1.5] },
  /** The opening at the back left, round the first post: [x0, z0, x1, z1]. */
  corner: [-146.63, -31.25, -105.83, -17.6],
  /** Round holes: [x, z, radius]. The first is in the drawing; the second, round the other post, is assumed. */
  round: [[-114.3, 9.5, 3.3], [110.73, 25.52, 4.6]],
} as const;

/**
 * What is fixed inside the case (D-100). Positions follow the drawings (the plate's six slots, the
 * foam's openings); the sizes of the parts themselves are judged from the build guide's photographs.
 */
export const INTERIOR = {
  /** A soft mounting block: it stands in a recess in the wall, under one of the plate's slots. */
  block: { width: 4, depth: 5.5, inWall: 0.8 },
  /** Room left round a block by the sheets that pass it. */
  blockClearance: 0.5,
  postRadius: 2.6,
  /** The small USB-C board at the middle of the back, on the floor of the case. */
  usbBoard: { width: 32, depth: 10, thickness: 1, gapToWall: 0.2 },
  usbShell: { width: 9, height: 3.2, depth: 7 },
} as const;

/** The hollow in the case, measured from the plate's top surface. */
export const CAVITY = {
  floor: -(PLATE.toPcb + PCB.thickness + CASE_FOAM.gap + CASE_FOAM.thickness + 0.3),
} as const;

/** How the parts stack above the plate's top surface. */
export const STACK = {
  /** Top of the switch housing. */
  housingTop: 6.6,
  /** Bottom edge of a keycap at rest. */
  capBottom: 6.0,
} as const;

/** How people actually type (Dhakal et al., CHI 2018, 136M keystrokes). */
export const TYPING = {
  meanKeypressMs: 116,
  meanIntervalMs: 239,
  fastIntervalMs: 120,
} as const;
