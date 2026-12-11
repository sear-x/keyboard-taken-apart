import { MAX_LIFT } from '../apart/timeline';

/**
 * Where the camera stands, worked out with plain numbers and no 3D library.
 *
 * The opening's line drawing is on screen before three.js has arrived, and it must sit exactly
 * where the solid board will appear. So the camera is solved once, here, and both the line drawing
 * (opening/outline-gl.ts) and the three.js camera (scene/camera.ts) are set from the same result.
 */

/** A box the camera should keep in frame: centred on x and z, standing on the desk. */
export interface Subject {
  halfWidth: number;
  halfDepth: number;
  height: number;
  /** Where the box stands on the desk, if not at the origin: [x, z] in millimetres. */
  centre?: readonly [number, number];
}

export type ViewName = 'hero' | 'corner' | 'caps' | 'gap' | 'underside' | 'top' | 'row1' | 'row2' | 'row3' | 'row4' | 'row5';

export interface Pose {
  /** Degrees round the board from straight in front (positive = camera to the right). */
  yaw: number;
  /** Degrees above the desk. */
  pitch: number;
  /** Point looked at, millimetres. */
  target: [number, number, number];
  /** Fixed distance in millimetres, or 'fit' to frame the whole board. */
  distance: number | 'fit';
  /** When fitting: how much of the screen's half-width and half-height the board may use. */
  fill: [number, number];
  /** Move the picture down the screen by this fraction of its height, to clear text at the top. */
  shiftDown: number;
  /** Move the picture to the right by this fraction of the screen's width, to leave room for text. */
  shiftRight?: number;
  /** Stand this much further back than the distance says: 1.1 is a tenth further. */
  back?: number;
  /**
   * When fitting a subject that changes shape (the stack as it opens): round the corner between
   * "as wide as allowed" and "as tall as allowed". Without it the camera stands still while the
   * width is what limits it and then, the moment the height takes over, backs away at the full
   * speed the stack is growing: a step in its speed in the middle of the opening (measured: 3 mm
   * to 12 mm for each hundredth of a screen scrolled; animation review, D-139).
   */
  soft?: boolean;
}

/** A long lens, as product photographs use: little perspective distortion. */
export const LENS = { fov: 20, near: 20, far: 4000 } as const;

/**
 * Where the board sits on the two screens whose words share the screen with it: how much of the
 * screen's half-width and half-height it may use, and how far the picture is moved down and to the
 * right (fractions of the screen). The first screen keeps the board below the big title; the last
 * keeps it below and beside the words.
 *
 * These are tuned by eye on the slider panel in the dev server (app/tune.ts), which changes this
 * object while the page runs; the numbers here are what was settled on.
 */
export const FRAMING = {
  first: {
    wide: { fill: [0.74, 0.697] as [number, number], shiftDown: 0.075, shiftRight: -0.03 },
    tall: { fill: [0.86, 0.66] as [number, number], shiftDown: 0.045, shiftRight: 0 },
  },
  last: {
    wide: { fill: [0.72, 0.58] as [number, number], shiftDown: 0.09, shiftRight: 0.11 },
    tall: { fill: [0.9, 0.6] as [number, number], shiftDown: 0.1, shiftRight: 0 },
  },
};

/** Screens taller than this shape get the phone framing. */
export const isPortrait = (aspect: number): boolean => aspect < 0.8;

export function poseFor(view: ViewName, aspect: number, subject: Subject): Pose {
  const { halfWidth: w, halfDepth: d } = subject;
  const base = { fill: [0.8, 0.7] as [number, number], shiftDown: 0 };
  switch (view) {
    case 'corner':
      return { ...base, yaw: -38, pitch: 24, target: [-w + 22, 14, d - 6], distance: 250 };
    case 'caps':
      return { ...base, yaw: 16, pitch: 40, target: [-10, 30, 4], distance: 230 };
    case 'gap':
      return { ...base, yaw: 6, pitch: 62, target: [-48, 30, 8], distance: 150 };
    case 'top':
      return { ...base, yaw: 0, pitch: 89.5, target: [0, 20, 0], distance: 'fit', fill: [0.86, 0.8] };
    case 'row1':
    case 'row2':
    case 'row3':
    case 'row4':
    case 'row5': {
      // One row of keys from nearly straight above, to check its legends. On a tall screen the
      // row runs up the screen.
      const z = (Number(view.slice(3)) - 3) * 19.05;
      return isPortrait(aspect)
        ? { ...base, yaw: 90, pitch: 80, target: [0, 24, z], distance: 760 }
        : { ...base, yaw: 0, pitch: 80, target: [0, 24, z], distance: 470 };
    }
    case 'underside':
    case 'hero':
    default:
      return isPortrait(aspect)
        ? // Between the title at the top and the line and colour choices at the bottom.
          { yaw: 80, pitch: 52, target: [0, 16, 0], distance: 'fit', ...FRAMING.first.tall }
        : { yaw: 7, pitch: 36, target: [0, 16, 0], distance: 'fit', ...FRAMING.first.wide };
  }
}

/**
 * The view the opening's drawing is made in: a little more from above and a little squarer to the
 * board than the settled view, like a sheet on a drawing board. `settle` runs 0 (drawing view) to
 * 1 (the settled view, exactly).
 */
export const OPENING_SWING = {
  yaw: -10,
  pitch: 8,
  /**
   * The drawing view shows more of the board's top, which pushed its far corner up under the page
   * text. On wide screens the picture is moved down by this fraction of the screen's height while
   * in the drawing view (M2 review, finding 9).
   */
  shiftDown: 0.045,
} as const;

export function openingPose(settled: Pose, settle: number, wide = true, push = 0): Pose {
  if (settle >= 1 && push <= 0) return settled;
  const away = 1 - settle;
  return {
    ...settled,
    // On a wide screen the drawing is made square-on, and turns to the settled view as it fills.
    yaw: wide ? settled.yaw * settle : settled.yaw + OPENING_SWING.yaw * away,
    pitch: settled.pitch + OPENING_SWING.pitch * away,
    shiftDown: settled.shiftDown + (wide ? OPENING_SWING.shiftDown * away : 0),
    // The camera starts a little further back and comes in while the board fills.
    back: 1 + push,
  };
}

export interface SolvedView {
  position: [number, number, number];
  target: [number, number, number];
  aspect: number;
  shiftDown: number;
  shiftRight: number;
  /** Millimetres from the camera to the point it looks at. */
  distance: number;
  /** World to clip space, column-major, ready for a shader. */
  viewProjection: Float32Array;
  /** How fast clip depth changes with distance; lets a shader nudge lines toward the camera in millimetres. */
  depthScale: number;
}

export function createSolvedView(): SolvedView {
  return {
    position: [0, 0, 1],
    target: [0, 0, 0],
    aspect: 1,
    shiftDown: 0,
    shiftRight: 0,
    distance: 1,
    viewProjection: new Float32Array(16),
    depthScale: 0,
  };
}

const projection = new Float32Array(16);
const viewMatrix = new Float32Array(16);

function setProjection(aspect: number, shiftDown: number, shiftRight: number): void {
  const f = 1 / Math.tan((LENS.fov * Math.PI) / 360);
  projection.fill(0);
  projection[0] = f / aspect;
  projection[5] = f;
  // Shifting the lens, as a view camera does: the picture moves down without changing its angle.
  projection[8] = -2 * shiftRight;
  projection[9] = 2 * shiftDown;
  projection[10] = -(LENS.far + LENS.near) / (LENS.far - LENS.near);
  projection[11] = -1;
  projection[14] = (-2 * LENS.far * LENS.near) / (LENS.far - LENS.near);
}

function setView(eye: readonly number[], target: readonly number[]): void {
  // Camera axes: z points from the target back to the eye, x to the right, y up.
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl;
  zy /= zl;
  zz /= zl;
  // x = up × z, with up = (0, 1, 0).
  let xx = zz;
  let xz = -zx;
  const xl = Math.hypot(xx, xz) || 1;
  xx /= xl;
  xz /= xl;
  // y = z × x
  const yx = zy * xz;
  const yy = zz * xx - zx * xz;
  const yz = -zy * xx;

  viewMatrix[0] = xx;
  viewMatrix[1] = yx;
  viewMatrix[2] = zx;
  viewMatrix[3] = 0;
  viewMatrix[4] = 0;
  viewMatrix[5] = yy;
  viewMatrix[6] = zy;
  viewMatrix[7] = 0;
  viewMatrix[8] = xz;
  viewMatrix[9] = yz;
  viewMatrix[10] = zz;
  viewMatrix[11] = 0;
  viewMatrix[12] = -(xx * eye[0] + xz * eye[2]);
  viewMatrix[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  viewMatrix[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  viewMatrix[15] = 1;
}

function multiply(a: Float32Array, b: Float32Array, out: Float32Array): void {
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
}

/** Largest |x| and |y| in screen space (-1..1) over the subject's eight corners. */
function extent(m: Float32Array, subject: Subject): [number, number] {
  let x = 0;
  let y = 0;
  const cx = subject.centre?.[0] ?? 0;
  const cz = subject.centre?.[1] ?? 0;
  for (let i = 0; i < 8; i += 1) {
    const px = cx + (i & 1 ? subject.halfWidth : -subject.halfWidth);
    const py = i & 2 ? subject.height : 0;
    const pz = cz + (i & 4 ? subject.halfDepth : -subject.halfDepth);
    const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
    x = Math.max(x, Math.abs((m[0] * px + m[4] * py + m[8] * pz + m[12]) / w));
    y = Math.max(y, Math.abs((m[1] * px + m[5] * py + m[9] * pz + m[13]) / w));
  }
  return [x, y];
}

/** How sharply a soft fit turns its corner: higher is sharper. At 6 the camera is never more than an eighth further back than a hard fit. */
const SOFT_FIT = 6;

/** Place the camera for `pose` on a screen of the given shape. Writes into and returns `out`. */
export function solveView(pose: Pose, aspect: number, subject: Subject, out: SolvedView): SolvedView {
  const yaw = (pose.yaw * Math.PI) / 180;
  const pitch = (pose.pitch * Math.PI) / 180;
  const dx = Math.sin(yaw) * Math.cos(pitch);
  const dy = Math.sin(pitch);
  const dz = Math.cos(yaw) * Math.cos(pitch);

  const shiftRight = pose.shiftRight ?? 0;
  setProjection(aspect, pose.shiftDown, shiftRight);
  const place = (distance: number) => {
    out.distance = distance;
    out.position[0] = pose.target[0] + dx * distance;
    out.position[1] = pose.target[1] + dy * distance;
    out.position[2] = pose.target[2] + dz * distance;
    setView(out.position, pose.target);
    multiply(projection, viewMatrix, out.viewProjection);
  };

  if (pose.distance === 'fit') {
    // Find the nearest distance at which the whole board is inside the allowed part of the screen.
    let near = 100;
    let far = 6000;
    for (let i = 0; i < 24; i += 1) {
      const middle = (near + far) / 2;
      place(middle);
      const [x, y] = extent(out.viewProjection, subject);
      const over = pose.soft
        ? (x / pose.fill[0]) ** SOFT_FIT + (y / pose.fill[1]) ** SOFT_FIT > 1
        : x > pose.fill[0] || y > pose.fill[1];
      if (over) near = middle;
      else far = middle;
    }
    place(far * (pose.back ?? 1));
  } else {
    place(pose.distance * (pose.back ?? 1));
  }

  out.target[0] = pose.target[0];
  out.target[1] = pose.target[1];
  out.target[2] = pose.target[2];
  out.aspect = aspect;
  out.shiftDown = pose.shiftDown;
  out.shiftRight = shiftRight;
  out.depthScale = Math.abs(projection[14]);
  return out;
}

/**
 * Where the camera goes as the first screen scrolls away, before anything lifts: closer to the
 * board, and a little lower. The page's first movement is toward the board (M4 round, item 8).
 */
export function approachPose(aspect: number): Pose {
  return isPortrait(aspect)
    ? { yaw: 74, pitch: 44, target: [0, 16, 0], distance: 'fit', fill: [0.97, 0.9], shiftDown: 0.03 }
    : { yaw: 29, pitch: 29, target: [0, 16, 0], distance: 'fit', fill: [0.93, 0.8], shiftDown: 0.03 };
}

/**
 * The view for "pull it apart": lower and further round, so the gaps between the layers show, and
 * far enough back for the whole stack. On a wide screen the picture sits to the right, leaving the
 * left for the text lines; on a tall one the board lies across the screen and the stack runs up it.
 */
export function apartPose(aspect: number, open = 1): Pose {
  // Aimed at the middle of the stack's height as it stands (`open` is 0 together to 1 apart), so
  // the stack sits in the middle of the screen from the first millimetre to the last.
  const middle = (APART_TOP * apartLiftScale(aspect) * open) / 2 + 12;
  return isPortrait(aspect)
    ? { yaw: 28, pitch: 24, target: [0, middle, 0], distance: 'fit', fill: [0.9, 0.7], shiftDown: -0.03, soft: true }
    : { yaw: 34, pitch: 20, target: [0, middle, 0], distance: 'fit', fill: [0.92, 0.9], shiftDown: 0.02, shiftRight: 0.13, soft: true };
}

/** How far the top layer lifts on a wide screen, millimetres. */
const APART_TOP = MAX_LIFT;

/** The gaps are wider on a tall screen, which has the height for them. */
export function apartLiftScale(aspect: number): number {
  return isPortrait(aspect) ? 1.5 : 1;
}

/**
 * The view for "every switch pulls out": close on the assembled board, low enough that a switch
 * standing above it is seen from the side. The words sit above the board.
 */
export function swapPose(aspect: number): Pose {
  return isPortrait(aspect)
    ? { yaw: 74, pitch: 38, target: [0, 24, 0], distance: 'fit', ...FRAMING.last.tall }
    : { yaw: 22, pitch: 27, target: [0, 24, 0], distance: 'fit', ...FRAMING.last.wide };
}

const fromView = createSolvedView();
const toView = createSolvedView();
const between: Pose = { yaw: 0, pitch: 0, target: [0, 0, 0], distance: 1, fill: [1, 1], shiftDown: 0, shiftRight: 0 };

/**
 * A view part of the way from one pose to another: `share` 0 is `from`, 1 is `to`. Each end is
 * framed for its own subject, and angle, distance, aim and lens shift are blended between them.
 */
export function solveBlend(
  from: Pose,
  fromSubject: Subject,
  to: Pose,
  toSubject: Subject,
  share: number,
  aspect: number,
  out: SolvedView,
): SolvedView {
  if (share <= 0) return solveView(from, aspect, fromSubject, out);
  if (share >= 1) return solveView(to, aspect, toSubject, out);
  const a = solveView(from, aspect, fromSubject, fromView);
  const b = solveView(to, aspect, toSubject, toView);
  const mix = (x: number, y: number) => x + (y - x) * share;
  between.yaw = mix(from.yaw, to.yaw);
  between.pitch = mix(from.pitch, to.pitch);
  between.target[0] = mix(from.target[0], to.target[0]);
  between.target[1] = mix(from.target[1], to.target[1]);
  between.target[2] = mix(from.target[2], to.target[2]);
  between.distance = mix(a.distance, b.distance);
  between.shiftDown = mix(a.shiftDown, b.shiftDown);
  between.shiftRight = mix(a.shiftRight, b.shiftRight);
  return solveView(between, aspect, toSubject, out);
}

const mixFrom = createSolvedView();
const mixTo = createSolvedView();

/**
 * The pose part of the way from one to another, as a pose of its own (with a plain distance, so
 * it no longer needs a subject to be framed against). This is what lets any number of sections
 * hand the camera on down the page: each one mixes its pose into whatever the sections above it
 * left (scene/sections.ts). The arithmetic is the same as `solveBlend`.
 */
export function mixPose(
  from: Pose,
  fromSubject: Subject,
  to: Pose,
  toSubject: Subject,
  share: number,
  aspect: number,
  out: Pose,
): Pose {
  const a = solveView(from, aspect, fromSubject, mixFrom);
  const b = solveView(to, aspect, toSubject, mixTo);
  const mix = (x: number, y: number) => x + (y - x) * share;
  out.yaw = mix(from.yaw, to.yaw);
  out.pitch = mix(from.pitch, to.pitch);
  out.target = [mix(from.target[0], to.target[0]), mix(from.target[1], to.target[1]), mix(from.target[2], to.target[2])];
  out.distance = mix(a.distance, b.distance);
  out.shiftDown = mix(a.shiftDown, b.shiftDown);
  out.shiftRight = mix(a.shiftRight, b.shiftRight);
  return out;
}
