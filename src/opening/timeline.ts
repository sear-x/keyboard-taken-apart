import { easeOutGentle } from '../motion/easing';
import { stepSpring } from '../motion/spring';
import { ROW_STAGGER, SHADOW_LAG } from './fill';

/**
 * The opening as a function of time (choreography in DECISIONS.md, M2 entries; retimed after the
 * M2 review, D-068).
 *
 * Times below are counted from the first frame: the pen starts on it and never waits (the solid
 * board is prepared in short pieces between frames while it draws; owner's round after M4, item 3).
 *
 *   0 s      the pen starts; the case outline leads, the keys follow left to right. The camera
 *            is a tenth further back than it will end, and starts to drift in
 *   0.5 s    the pen is about four fifths of the way across and slowing. Two things start here:
 *            - the camera begins to settle from the drawing view to the three-quarter view. It does
 *              this whether or not the solid board is ready, so the picture is never left standing
 *              still while it waits;
 *            - the fill starts crossing left to right, back row first and each row a little
 *              behind the last, if the solid board is ready (otherwise as soon as it is). Each
 *              keycap lands as the front reaches it; each line fades as the board behind it
 *              fills; the shadow follows just behind. The camera comes in the rest of the way
 *              while it does.
 *   0.9 s    the drawing is complete
 *   1.3 s    the board is fully solid
 *   ~1.7 s   the camera is at rest (about 1.2 s after it starts)
 *
 * There is no loader; on a slow connection the finished drawing, already turned to the
 * three-quarter view, waits for the board and then fills.
 *
 * Everything here is a pure function of scene time, so it can be stepped frame by frame for
 * review capture and tested without a browser.
 */
export interface OpeningState {
  /** Pen position along the drawing, 0..1. */
  pen: number;
  /**
   * Overall line opacity, 0..1. The fade itself is local: each line fades as the board behind it
   * fills (see outline-gl.ts), so this stays at 1 until the opening is over.
   */
  lines: number;
  /** The fill's front, as a fraction of the board's width; the board is solid left of it. */
  fillFront: number;
  /** Width of the fill's soft edge, same units. */
  fillBand: number;
  /** Camera: 0 is the drawing view, 1 is the settled three-quarter view. */
  settle: number;
  /** How much further back than its place the camera stands, as a fraction of its distance. */
  push: number;
  /** The board is fully solid. */
  filled: boolean;
  /** Something is changing on screen right now. False while a finished drawing waits for the board. */
  moving: boolean;
  /** The opening is over. */
  done: boolean;
}

export const OPENING = {
  drawSeconds: 0.75,
  /**
   * Where the pen already is on the very first frame. Nobody sees a frame before the first, so
   * this costs nothing in motion, and it means the first frame shows the start of a drawing (the
   * case's left end and the first keys) instead of two short strokes.
   */
  penHeadStart: 0.2,
  /**
   * Seconds after the pen starts at which the camera begins to settle and the fill may begin. The
   * pen is about 80% across by then, on the slow end of its curve: by eye it has nearly finished,
   * so anything that waited for its true end would read as a second gesture (M2 review, finding 5).
   */
  followSeconds: 0.42,
  fillSeconds: 0.67,
  fillBand: 0.3,
  /** With "reduce motion": the complete drawing shows for at least this long, then cross-fades. */
  calmHoldSeconds: 0.25,
  calmFadeSeconds: 0.3,
  /**
   * The camera starts this much further back and comes in: a little while the pen draws, the rest
   * while the board fills, ending `pushTail` seconds after the fill so it lands softly.
   */
  push: 0.1,
  pushWhileDrawing: 0.03,
  pushDrift: 2,
  pushTail: 0.4,
  /** Camera settle: a critically damped spring (no overshoot), at rest about 1.2 s after it starts. */
  settle: { stiffness: 56.25, damping: 15 },
} as const;

/**
 * The front starts a little to the left of the board, because the shadow under the board reaches
 * that far, and ends where every part of the board, and the shadow trailing it, is solid.
 */
export const FRONT_START = -0.25;
const FRONT_END = 1 + OPENING.fillBand + SHADOW_LAG + ROW_STAGGER;
/** A drawing still waiting for its board after this long has stopped drifting; the loop may rest. */
const DRIFT_SECONDS = 8;
/** A band so wide that the fill is the same everywhere: a plain fade, no travelling front. */
const CALM_BAND = 1000;
/** The camera counts as at rest this close to its target: far less than a pixel of movement. */
const SETTLE_REST = 1e-3;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

const SETTLED: OpeningState = {
  pen: 1,
  lines: 0,
  fillFront: FRONT_END,
  fillBand: OPENING.fillBand,
  settle: 1,
  push: 0,
  filled: true,
  moving: false,
  done: true,
};

/** The state after the opening, and for pages that skip it. */
export function settledOpening(): OpeningState {
  return SETTLED;
}

/**
 * @param time     Scene time, seconds.
 * @param penAt    The time at which the pen started, or null while it is held on the first frame.
 * @param readyAt  The time at which the solid board became drawable, or null if it is not yet.
 * @param calm     The visitor asked for reduced motion.
 * @param turnAt   Leave out for the usual timing (the camera starts to turn `followSeconds` after
 *                 the pen). Otherwise the time at which the camera starts to turn, or null if it
 *                 has not yet: used where nothing can be drawn while the board is prepared, so the
 *                 turn waits and happens together with the fill (app/shader-build.ts).
 */
export function openingAt(
  time: number,
  penAt: number | null,
  readyAt: number | null,
  calm: boolean,
  turnAt?: number | null,
): OpeningState {
  if (calm) {
    // No pen, no travelling front, no camera move: the whole drawing, then a cross-fade.
    const start = readyAt === null ? Infinity : Math.max(readyAt, OPENING.calmHoldSeconds);
    const fade = clamp01((time - start) / OPENING.calmFadeSeconds);
    if (fade >= 1) return SETTLED;
    return {
      pen: 1,
      lines: 1,
      // With a band this wide, (front - u) / band is the same for every u: `fade` everywhere.
      fillFront: fade * CALM_BAND,
      fillBand: CALM_BAND,
      settle: 1,
      push: 0,
      filled: false,
      // A fade that is due counts as moving before it has begun: while the drawing is being held
      // for its minimum time nothing changes on screen, but the loop must keep running to reach the
      // fade. (With `fade > 0` here the loop slept through the hold and never woke.)
      moving: Number.isFinite(start),
      done: false,
    };
  }

  const sincePen = penAt === null ? 0 : Math.max(time - penAt, 0);
  const pen =
    OPENING.penHeadStart + (1 - OPENING.penHeadStart) * easeOutGentle(clamp01(sincePen / OPENING.drawSeconds));

  const sinceFollow = turnAt === undefined ? sincePen - OPENING.followSeconds : turnAt === null ? -1 : time - turnAt;
  const rawSettle =
    sinceFollow > 0 ? stepSpring({ position: 0, velocity: 0 }, 1, OPENING.settle, sinceFollow).position : 0;
  const settled = 1 - rawSettle < SETTLE_REST;
  const settle = settled ? 1 : rawSettle;

  const fillStart = readyAt === null || penAt === null ? Infinity : Math.max(readyAt, penAt + OPENING.followSeconds);
  const sinceFill = time - fillStart;
  const fill = sinceFill > 0 ? clamp01(sinceFill / OPENING.fillSeconds) : 0;
  const filled = fill >= 1;
  // The camera comes in: a slow drift from the first frame, which also keeps a drawing that is
  // waiting for a late board from standing dead still, then the rest of the way with the fill.
  const arriving = sinceFill > 0 ? clamp01(sinceFill / (OPENING.fillSeconds + OPENING.pushTail)) : 0;
  const drifted = OPENING.pushWhileDrawing * (1 - Math.exp(-sincePen / OPENING.pushDrift));
  const push = (OPENING.push - drifted) * (1 - easeOutGentle(arriving));
  if (filled && settled && arriving >= 1) return SETTLED;

  return {
    pen,
    lines: 1,
    fillFront: FRONT_START + easeOutGentle(fill) * (FRONT_END - FRONT_START),
    fillBand: OPENING.fillBand,
    settle,
    push,
    filled,
    // A fill that is due counts as moving from its very first frame, when no time has passed yet:
    // otherwise a board that arrives after everything else has come to rest never starts to fill.
    moving: penAt === null || pen < 1 || !settled || Number.isFinite(fillStart) || sincePen < DRIFT_SECONDS,
    done: false,
  };
}
