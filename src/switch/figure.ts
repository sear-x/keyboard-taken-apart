import * as k from './iso-kit';
import { BLADE, FIXED, HALF, LEG, MEETING, PINS, SPRING, WALL, Z, bladeLean, bladeLine, legOutline } from './model';
import { box, coilUp, faceSvgOn, nearWall, prismSvg, strip } from './shapes';

/**
 * The drawing of one switch, cut open (anatomy skill, size "Figure").
 *
 * The object is the real thing on a small stand: a switch seated in a piece of the plate, over a
 * piece of the circuit board with its socket, and a lamp wired to the socket that lights when the
 * switch's two contacts touch. The near quarter of everything is cut away, so the stem, the
 * spring and the contacts can be seen working. The stem, spring and blade are whole.
 *
 * Painter's order. Every housing part lies behind one of the two cut planes (x = 0 and y = 0),
 * and the viewer stands on the far side of both, so: the far walls first, then what stands in the
 * middle, then the contacts on the right-hand cut, then the near walls and the roof, then the top
 * of the stem (clipped where the roof hides it). Moving parts are drawn once and slid.
 */
export const VIEW = { width: 600, height: 480 } as const;

const TALLEST: k.Point3 = [0, 0, Z.stemTop + 0.6];
const BASE: k.Plan = { x: -HALF.base, y: -HALF.base, w: HALF.base * 2, d: HALF.base * 2, r: 2 };
const BASE_THICK = 2;
const FOOT = 1;
const LAMP: k.Plane = [8, 8];

export const P: k.Projection = k.fitProjection(
  [...k.boxCorners(BASE, Z.baseTop - BASE_THICK - FOOT, Z.baseTop), TALLEST],
  VIEW.width,
  VIEW.height,
  { pad: 22, azimuth: 45 },
);

const at = (point: k.Point3): k.Flat => k.iso(point, P);
const S = (paths: k.SolidPaths, style?: k.SolidStyle): string => k.solidSvg(paths, style);
const L = (d: string, style?: k.LineStyle): string => k.lineSvg(d, style);
const D = (points: k.Flat[], style?: { size?: number; tone?: k.Tone }): string => k.dotsSvg(points, style);
const tint = (name: string, ...parts: string[]): string => `<g class="cw cw-${name}">${parts.join('')}</g>`;
const byDepth = (points: k.Plane[]): k.Plane[] =>
  [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const rect = (x0: number, x1: number, y0: number, y1: number, r = 0): k.Plan => ({ x: x0, y: y0, w: x1 - x0, d: y1 - y0, r });
const prism = (ring: k.Plane[], z0: number, z1: number): k.SolidPaths => k.extrude(ring, z0, z1 - z0, P, { convex: false });

/** A square with its near quarter cut away. */
const cutSquare = (half: number): k.Plane[] => [
  [-half, -half],
  [half, -half],
  [half, 0],
  [0, 0],
  [0, half],
  [-half, half],
];
/** The two far walls of a square housing, as one piece. */
const farWalls = (half: number, wall: number): k.Plane[] => [
  [-half, -half],
  [half - wall, -half],
  [half - wall, -half + wall],
  [-half + wall, -half + wall],
  [-half + wall, half - wall],
  [-half, half - wall],
];
/** What is left of the two near walls: each runs from its far corner to the cut. */
const leftWall = (half: number, wall: number): k.Plan => rect(-half, 0, half - wall, half);
const rightWall = (half: number, wall: number): k.Plan => rect(half - wall, half, -half, 0);

function stand(): string {
  const out: string[] = [`<path class="iso-halo" d="${k.haloOf(BASE, Z.baseTop - BASE_THICK - FOOT, BASE_THICK, P)}"/>`];
  const bottom = Z.baseTop - BASE_THICK;
  for (const [x, y] of byDepth(k.corners(BASE, 3))) {
    out.push(S(k.cylinder(x, y, 1.7, bottom - FOOT, 0.35, P, 28), { tone: 'lo' }));
    out.push(S(k.cylinder(x, y, 1.3, bottom - FOOT + 0.35, FOOT - 0.35, P, 28), { tone: 'mid' }));
  }
  out.push(S(k.slabOf(BASE, bottom, BASE_THICK, P, 8, 0.3), { tone: 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(BASE, 1.1), Z.baseTop, P), { tone: 'faint' }));
  const screws = k.corners(BASE, 2);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 0.55, Z.baseTop, P, 16)).join(''), { tone: 'lo' }));
  out.push(D(screws.map(([x, y]) => at([x, y, Z.baseTop])), { size: 0.55 }));
  // A maker's plate with no maker: three ruled lines stand for its print.
  const plate = rect(-10.8, -4.6, 8.1, 10.9, 0.3);
  out.push(S(k.slabOf(plate, Z.baseTop, 0.2, P, 4), { tone: 'lo', crease: 'none' }));
  out.push(L(k.planOutline(k.insetPlan(plate, 0.4), Z.baseTop + 0.2, P), { tone: 'faint' }));
  out.push(
    L(
      [4.4, 3.2, 3.8]
        .map((length, row) => k.lineOnTop([-9.9, 8.95 + row * 0.6], [-9.9 + length, 8.95 + row * 0.6], Z.baseTop + 0.2, P))
        .join(''),
      { tone: 'lo', free: true },
    ),
  );
  out.push(D([at([-10.35, 10.45, Z.baseTop + 0.2]), at([-5.05, 10.45, Z.baseTop + 0.2])], { size: 0.45 }));
  // Where the lamp's light falls on the stand.
  out.push(`<path class="cw-pool" d="${k.ring(LAMP[0], LAMP[1], 5.2, Z.baseTop, P, 40)}"/>`);
  return tint('base', ...out);
}

/** Posts at the three far corners: they carry the circuit board over the stand, and the plate over the board. */
const POSTS: k.Plane[] = [
  [-8.5, -8.5],
  [-8.5, 8.5],
  [8.5, -8.5],
];

function boardAndPlate(): string {
  const out: string[] = [];
  out.push(
    tint(
      'steel',
      ...byDepth(POSTS).map(
        ([x, y]) =>
          S(k.cylinder(x, y, 1.15, Z.baseTop, 0.45, P, 24), { tone: 'mid' }) +
          S(k.cylinder(x, y, 0.75, Z.baseTop + 0.45, Z.boardBottom - Z.baseTop - 0.45, P, 24), { tone: 'mid', crease: 'none' }),
      ),
    ),
  );
  // The socket hangs under the board, cut through like everything else. Its metal ends are soldered to the board.
  const tab = (x0: number): string => S(k.slabOf(rect(x0, x0 + 0.8, -1.5, 0), -7.3, 0.7, P, 2), { tone: 'mid' });
  out.push(tint('steel', tab(2.5)));
  out.push(tint('socket', S(k.slabOf(rect(3.3, 6.7, -4.6, 0), -8.6, 2, P, 2), { tone: 'mid' })));
  out.push(tint('steel', tab(6.7)));
  const clip = (c: number): string =>
    faceSvgOn(
      [
        [c - 0.5, -6.8],
        [c - 0.27, -6.8],
        [c - 0.27, -8.1],
        [c + 0.27, -8.1],
        [c + 0.27, -6.8],
        [c + 0.5, -6.8],
        [c + 0.5, -8.35],
        [c - 0.5, -8.35],
      ],
      'y',
      0,
      P,
      'mid',
    );
  out.push(tint('steel', clip(PINS.blade), clip(PINS.fixed)));
  out.push(tint('board', S(prism(cutSquare(HALF.board), Z.boardBottom, Z.boardTop), { tone: 'mid' })));
  out.push(
    tint(
      'steel',
      ...byDepth(POSTS).map(([x, y]) => S(k.cylinder(x, y, 0.8, Z.boardTop, Z.plateBottom - Z.boardTop, P, 24), { tone: 'mid', crease: 'none' })),
    ),
  );
  return out.join('');
}

function lowerHousing(): string {
  const out: string[] = [];
  out.push(S(prism(cutSquare(HALF.body), Z.boardTop, Z.floorTop), { tone: 'hi' }));
  out.push(S(prism(farWalls(HALF.body, WALL), Z.floorTop, Z.plateTop), { tone: 'hi' }));
  // The left near wall is hidden by the plate, all but where the cut goes through it.
  out.push(faceSvgOn(box(HALF.body - WALL, HALF.body, Z.floorTop, Z.plateTop), 'x', 0, P));
  return tint('bottom', ...out);
}

function plate(): string {
  const p = HALF.plate;
  const h = HALF.body;
  const ring: k.Plane[] = [
    [-p, -p],
    [p, -p],
    [p, 0],
    [h, 0],
    [h, -h],
    [-h, -h],
    [-h, h],
    [0, h],
    [0, p],
    [-p, p],
  ];
  const out = [S(prism(ring, Z.plateBottom, Z.plateTop), { tone: 'mid' })];
  out.push(L(POSTS.map(([x, y]) => k.ring(x, y, 0.85, Z.plateTop, P, 18)).join(''), { tone: 'lo' }));
  out.push(D(POSTS.map(([x, y]) => at([x, y, Z.plateTop])), { size: 0.6 }));
  return tint('plate', ...out);
}

/** The far walls of everything above the plate, bottom to top. */
function farUpper(): string {
  return (
    tint('bottom', S(prism(farWalls(HALF.rim, HALF.rim - HALF.body + WALL), Z.plateTop, Z.rimTop), { tone: 'hi' })) +
    tint(
      'top',
      S(prism(farWalls(HALF.lower, WALL), Z.rimTop, Z.shoulder), { tone: 'hi' }),
      S(prism(farWalls(HALF.upper, WALL), Z.shoulder, Z.roofBottom), { tone: 'hi' }),
    )
  );
}

const TUBE = { radius: 1.5, top: -1.2 } as const;

/** The fixed contact's tab and pad: behind the blade. */
function fixedTab(): string {
  const [x0, x1] = FIXED.tab;
  return tint(
    'gold',
    prismSvg(box(x0, x1, FIXED.tabBottom, FIXED.armZ[0]), 'y', 0, -FIXED.depth, P),
    prismSvg(
      [
        [x1, FIXED.padZ - 0.2],
        [FIXED.padX, FIXED.padZ - 0.13],
        [FIXED.padX, FIXED.padZ + 0.13],
        [x1, FIXED.padZ + 0.2],
      ],
      'y',
      0,
      -FIXED.depth * 0.7,
      P,
    ),
  );
}

/** The fixed contact's post and arm, in front of the blade, and both legs going down into the socket. */
function fixedPost(): string {
  const [p0, p1] = FIXED.post;
  const [a0, a1] = FIXED.armZ;
  const pin = (c: number, top: number): string => faceSvgOn(box(c - PINS.half, c + PINS.half, PINS.bottom, top), 'y', 0, P);
  return tint(
    'gold',
    prismSvg(
      [
        [p0, Z.floorTop],
        [p1, Z.floorTop],
        [p1, a1],
        [FIXED.tab[0], a1],
        [FIXED.tab[0], a0],
        [p0, a0],
      ],
      'y',
      0,
      -FIXED.depth,
      P,
    ),
    pin(PINS.blade, BLADE.pivot[1] - BLADE.thick / 2),
    pin(PINS.fixed, Z.floorTop),
  );
}

function nearUpper(): string {
  const rimWall = HALF.rim - HALF.body + WALL;
  const out: string[] = [];
  // The right near wall below the plate shows only where the cut goes through it.
  out.push(tint('bottom', faceSvgOn(box(HALF.body - WALL, HALF.body, Z.floorTop, Z.plateTop), 'y', 0, P)));
  out.push(
    tint(
      'bottom',
      S(k.slabOf(leftWall(HALF.rim, rimWall), Z.plateTop, Z.rimTop - Z.plateTop, P, 1), { tone: 'hi' }),
      S(k.slabOf(rightWall(HALF.rim, rimWall), Z.plateTop, Z.rimTop - Z.plateTop, P, 1), { tone: 'hi' }),
    ),
  );
  const latch = 1.1;
  out.push(
    tint(
      'top',
      S(k.slabOf(leftWall(HALF.lower, WALL), Z.rimTop, Z.shoulder - Z.rimTop, P, 1), { tone: 'hi' }),
      S(k.slabOf(rightWall(HALF.lower, WALL), Z.rimTop, Z.shoulder - Z.rimTop, P, 1), { tone: 'hi' }),
      // The catches that hold the two halves of the housing together.
      S(k.slabOf(rect(-5.4, -3.4, HALF.lower, HALF.lower + 0.25), Z.rimTop, latch, P, 1), { tone: 'hi' }),
      S(k.slabOf(rect(HALF.lower, HALF.lower + 0.25, -5.4, -3.4), Z.rimTop, latch, P, 1), { tone: 'hi' }),
      S(k.slabOf(leftWall(HALF.upper, WALL), Z.shoulder, Z.roofBottom - Z.shoulder, P, 1), { tone: 'hi' }),
      S(k.slabOf(rightWall(HALF.upper, WALL), Z.shoulder, Z.roofBottom - Z.shoulder, P, 1), { tone: 'hi' }),
    ),
  );
  const u = HALF.upper;
  const o = HALF.hole;
  const roof: k.Plane[] = [
    [-u, -u],
    [u, -u],
    [u, 0],
    [o, 0],
    [o, -o],
    [-o, -o],
    [-o, o],
    [0, o],
    [0, u],
    [-u, u],
  ];
  out.push(
    tint(
      'top',
      S(prism(roof, Z.roofBottom, Z.roofTop), { tone: 'hi' }),
      // The slot a light shines up through, and the marks the mould leaves.
      L(k.planOutline(rect(-2.2, 2.2, -5.7, -4.3, 0.6), Z.roofTop, P, 6), { tone: 'lo' }),
      D([at([-5.4, -5.4, Z.roofTop]), at([5.4, -5.4, Z.roofTop]), at([-5.4, 5.4, Z.roofTop])], { size: 0.5 }),
    ),
  );
  return out.join('');
}

/** What the roof hides of the stem's top: everything below the near edges of the hole. */
function stemClip(): string {
  const o = HALF.hole;
  const a = at([-o, o, Z.roofTop]);
  const b = at([0, o, Z.roofTop]);
  const c = at([o, 0, Z.roofTop]);
  const d = at([o, -o, Z.roofTop]);
  const far = VIEW.height + 40;
  return k.pathOf(
    [[-40, -40], [-40, a[1]], a, b, [b[0], far], [c[0], far], c, d, [VIEW.width + 40, d[1]], [VIEW.width + 40, -40]],
    true,
  );
}

/** Looking down the hole in the roof it is dark: the floor of the hole, in shadow. */
function holeDark(): string {
  const o = HALF.hole;
  return `<path class="cw-dark" d="${k.onTop(cutSquare(o), Z.roofBottom, P, true)}"/>`;
}

function stemTop(): string {
  const c = HALF.collar;
  const arm = 2.05;
  const thick = 0.65;
  const cross: k.Plane[] = [
    [-thick, -arm],
    [thick, -arm],
    [thick, -thick],
    [arm, -thick],
    [arm, thick],
    [thick, thick],
    [thick, arm],
    [-thick, arm],
    [-thick, thick],
    [-arm, thick],
    [-arm, -thick],
    [-thick, -thick],
  ];
  return tint(
    'stem',
    S(k.slabOf(rect(-c, c, -c, c, 0.4), Z.bodyTop, Z.collarTop - Z.bodyTop, P, 5, 0.12), { tone: 'hi' }),
    L(k.planOutline(rect(-c + 0.5, c - 0.5, -c + 0.5, c - 0.5, 0.3), Z.collarTop, P, 4), { tone: 'faint' }),
    S(prism(cross, Z.collarTop, Z.stemTop), { tone: 'hi' }),
  );
}

function stemBody(): string {
  const s = HALF.stem;
  const plan = rect(-s, s, -s, s, 0.5);
  return tint(
    'stem',
    S(k.slabOf(plan, Z.bodyBottom, Z.bodyTop - Z.bodyBottom, P, 5, 0.14), {
      tone: 'hi',
      // The line the mould leaves round the stem.
      inner: L(k.sideSeam(plan, Z.bodyBottom + 0.9, P, 5), { tone: 'faint' }),
    }),
    prismSvg(
      legOutline().map(([x, up]) => [x, Z.bodyBottom + up]),
      'y',
      0,
      -LEG.depth,
      P,
    ),
  );
}

function lamp(): string {
  const [x, y] = LAMP;
  const z = Z.baseTop;
  const wire = (points: k.Point3[]): string => k.pathOf(points.map(at));
  // From the socket's two ends, down to the stand and across it to the lamp.
  const leads = [
    wire([
      [2.9, 0, -7.3],
      [2.9, 0, z],
      [2.9, y, z],
      [x - 2, y, z],
    ]),
    wire([
      [7.1, 0, -7.3],
      [7.1, 0, z],
      [7.1, 4.4, z],
      [x, 4.4, z],
      [x, y - 2, z],
    ]),
  ];
  const ends: k.Flat[] = [at([2.9, 0, -7.3]), at([7.1, 0, -7.3]), at([x - 2, y, z]), at([x, y - 2, z])];
  const clip = (cx: number, cy: number, alongX: boolean): string =>
    S(k.slabOf(alongX ? rect(cx - 0.35, cx + 0.35, cy - 0.6, cy + 0.6, 0.15) : rect(cx - 0.6, cx + 0.6, cy - 0.35, cy + 0.35, 0.15), z, 0.3, P, 2), {
      tone: 'mid',
    });
  return (
    `<g class="cw-wire">${leads.map((d) => `<path d="${d}"/>`).join('')}${ends.map(([cx, cy]) => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="1.5"/>`).join('')}</g>` +
    tint('steel', clip(2.9, 4.2, false), clip(4.5, y, true), clip(7.1, 2.3, false)) +
    tint(
      'base',
      S(k.cylinder(x, y, 2, z, 0.5, P, 32), { tone: 'mid' }),
      L(k.knurl(x, y, 2, z, z + 0.5, 30, P, 0.08), { tone: 'lo' }),
      S(k.cylinder(x, y, 1.55, z + 0.5, 1.2, P, 32), { tone: 'mid' }),
      L(k.sideArc(x, y, 1.55, z + 1.1, P, 20), { tone: 'faint' }),
    ) +
    tint(
      'lens',
      S(k.cylinder(x, y, 1.25, z + 1.7, 0.7, P, 32), { tone: 'hi', crease: 'none' }),
      S(k.cylinder(x, y, 0.95, z + 2.4, 0.45, P, 28), { tone: 'hi', crease: 'none' }),
      S(k.cylinder(x, y, 0.55, z + 2.85, 0.25, P, 20), { tone: 'hi', crease: 'none' }),
    ) +
    `<circle class="cw-glow" cx="${at([x, y, z + 2.2])[0].toFixed(1)}" cy="${at([x, y, z + 2.2])[1].toFixed(1)}" r="34"/>`
  );
}

/** The spring's two halves with the stem `depth` millimetres down. */
export function springPaths(depth: number): { back: string; front: string } {
  return coilUp(Z.floorTop, Z.bodyBottom - depth, 0, 0, SPRING.radius, SPRING.turns, P);
}

/** The blade with the stem `depth` millimetres down. */
export function bladeSvg(depth: number): string {
  return prismSvg(strip(bladeLine(bladeLean(depth)), BLADE.thick), 'y', 0, -BLADE.depth, P);
}

/** How far a part that goes down with the stem has moved on the page, as an SVG transform. */
export const slide = (depth: number): string => k.translateAlong(P, [0, 0, -depth]);

export function buildFigure(): string {
  const spring = springPaths(0);
  const tube = k.cylinder(0, 0, TUBE.radius, Z.floorTop, TUBE.top - Z.floorTop, P, 28);
  const meet = at([MEETING[0], 0, MEETING[1]]);
  const body = [
    stand(),
    boardAndPlate(),
    lowerHousing(),
    plate(),
    farUpper(),
    // The middle: the guide tube, the spring round it, and the stem's pole going down into the tube.
    tint('bottom', S(tube, { tone: 'hi' })),
    `<path class="cw-spring" data-part="spring-back" data-half="back" d="${spring.back}"/>`,
    `<g data-part="pole">${tint('stem', S(k.cylinder(0, 0, 0.9, Z.bodyBottom - 3, 3, P, 20), { tone: 'hi', crease: 'none' }))}</g>`,
    tint('bottom', S(nearWall(0, 0, TUBE.radius, Z.floorTop, TUBE.top, P), { tone: 'hi' })),
    `<path class="cw-spring" data-part="spring-front" d="${spring.front}"/>`,
    `<g data-part="body">${stemBody()}</g>`,
    fixedTab(),
    `<g class="cw cw-gold" data-part="blade">${bladeSvg(0)}</g>`,
    fixedPost(),
    nearUpper(),
    `<clipPath id="cw-roof"><path d="${stemClip()}"/></clipPath>`,
    `<g clip-path="url(#cw-roof)">${holeDark()}<g data-part="top">${stemTop()}</g></g>`,
    lamp(),
    `<circle class="cw-spark" cx="${meet[0].toFixed(1)}" cy="${meet[1].toFixed(1)}" r="9"/>`,
  ];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="cutaway iso-svg" viewBox="0 0 ${VIEW.width} ${VIEW.height}" aria-hidden="true">` +
    body.join('') +
    '</svg>'
  );
}
