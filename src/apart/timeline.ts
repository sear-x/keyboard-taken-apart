import { cubicBezier } from '../motion/easing';

/**
 * How a layer's lift follows the scroll. Slower than a sine where the board is whole: the layers
 * leave their seats gently and come back to them gently. With the plain sine, now that every
 * layer moves together (D-134), the whole stack set off and landed at once, and the owner felt
 * it hit (D-137). The open end keeps the mild rounding.
 */
const easeLayers = cubicBezier(0.5, 0, 0.62, 1);

/** The camera's way round to the stack's view: gathers speed gently, then a long slowing. */
const easeStackView = cubicBezier(0.4, 0, 0.4, 1);

/**
 * "Pull it apart" as plain numbers (choreography in DECISIONS.md, M3 entries). No 3D library and
 * no browser, so it can be tested on its own.
 *
 * Everything is a function of one number, `t`. From 0 to 1 it is measured in "holds": 0 is the
 * moment the section pins to the screen and 1 is the end of its hold (one and a half screens of
 * scrolling later). From -1 to 0 the first screen is scrolling away: -1 is the top of the page.
 *
 *   -1.00   the top of the page. From the first pixel of scroll the camera moves in on the board
 *   -0.06   every layer starts to lift, together, as the camera arrives; from here the camera
 *           turns and backs away to keep the growing stack in frame
 *    0.86   every layer is at rest (the keycaps' front rows a moment later, see `rowLag`)
 *    0.985  the last line has arrived; only the last few pixels of scroll change nothing
 *
 * The layers open like a concertina: at every moment each gap is the same share of its final
 * size, so the gaps are equal all the way (owner's testing after M4, item 12). Before, each
 * layer started later than the one above, and for a long stretch the keycaps stood far above a
 * stack that had barely opened.
 *
 * Scrolling back is the same function run the other way. The case never moves.
 */
/** The real board's stack (DECISIONS.md D-100). The case, the eighth, stays on the desk. */
export const LAYER_NAMES = ['keycaps', 'switches', 'plate', 'plate foam', 'thin foam', 'circuit board', 'case foam'] as const;
export const LAYER_COUNT = LAYER_NAMES.length;
/** One text line per layer, plus one for the case. */
export const LINE_COUNT = LAYER_COUNT + 1;

interface LayerWindow {
  start: number;
  end: number;
  /** Millimetres lifted, square to the plate, when fully apart on a wide screen. */
  lift: number;
}

export const APART = {
  /** The top of the page. */
  approachStart: -1,
  /** The camera's move toward the board ends just after the keycaps have started to lift, so there is no moment when nothing moves. */
  approachEnd: 0.04,
  /** The camera moves in at an even rate up to this share of the way (0..1), then slows to rest. */
  approachKnee: 0.7,
  /**
   * The camera goes from the close view to the stack's view over this stretch of the scroll (in
   * `t`): it sets off as the move in begins to slow, and has arrived two thirds of the way
   * through the opening.
   */
  stackView: { from: -0.3, to: 0.6 },
  /** Screens of scrolling in the hold (apart.css: the section is two and a half screens tall, one of them pinned). */
  holdScreens: 1.5,
  /** Every layer moves over the same stretch of the scroll. */
  window: { start: -0.06, end: 0.86 },
  layers: [
    // The clear space you can see between one layer and the next is the same everywhere, 40 mm:
    // at the pulled-apart camera's angle that is just more than one sheet's depth on screen, so
    // no layer hides the one below. The lifts differ by more than 40 where two layers sit inside
    // each other when the board is whole: the caps reach 4.5 mm down over the switches, the
    // switches 8.3 mm down through the plate, the sockets 1.4 mm into the case foam's windows.
    // Each layer sets off a little after the one above it and all arrive together. Setting off
    // all at once, the first stretch showed seven sheets a few millimetres apart: a jumble. This
    // way the top comes clear first and each sheet below leaves a stack that is still closed.
    { start: -0.06, end: 0.86, lift: 296 },
    { start: 0.0, end: 0.86, lift: 251.5 },
    { start: 0.06, end: 0.86, lift: 203.4 },
    { start: 0.11, end: 0.86, lift: 163.4 },
    { start: 0.16, end: 0.86, lift: 123.4 },
    { start: 0.21, end: 0.86, lift: 83.4 },
    { start: 0.26, end: 0.86, lift: 42 },
  ] as readonly LayerWindow[],
  /**
   * The keycaps do not leave as one slab: the back row goes first and each row toward the front
   * follows this much later (in `t`), all arriving at the same height. Small beside the layers'
   * own movement (the front row is never more than about 8 mm behind the back one), so the gaps
   * still read as even (M3 review, the per-row movement declined then).
   */
  rowLag: 0.0035,
  /**
   * Beside the stack (a wide screen) a line belongs to its layer, so it follows the layer's own
   * lift, not the scroll: invisible until the layer is `from` millimetres clear of where it sat,
   * fully shown `over` millimetres later. The case does not move; its line follows the case foam,
   * the last thing to leave it, and waits until that is clear of the walls.
   */
  lineLift: { from: 10, over: 14, caseFrom: 24 },
  /**
   * On a tall screen there is one line on screen at a time, and each needs time to be read. The
   * first takes over at `lineAfter` and each next one `lineEvery` later, the case's last: eight
   * equal turns across the hold, whatever the layers' own starts (every layer has started before
   * its turn). Tied to the starts, the longest sentence had the shortest turn (M3 second animation
   * review).
   */
  lineAfter: 0.06,
  lineEvery: 0.11,
  /**
   * What is drawn chases the scroll position on this spring: critically damped (no overshoot),
   * within a hundredth of its target about 0.35 s after the scroll stops.
   */
  follow: { stiffness: 170, damping: 2 * Math.sqrt(170) },
  /**
   * With "reduce motion" there are two still pictures and a fade between them. The thresholds
   * differ by direction so that resting near the boundary cannot flip back and forth. The change
   * comes just after the section pins: nothing else happens during the hold, so a later change
   * would leave most of it as dead scrolling under a heading that promises layers.
   */
  calm: { apartAbove: 0.12, togetherBelow: 0.04, fadeSeconds: 0.15 },
  /** Keycaps stop answering key presses once they are this many millimetres clear of their switches. */
  seatedWithin: 6,
} as const;

/** The largest lift of any layer, before scaling. */
export const MAX_LIFT = APART.layers[0].lift;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

/** Where the scroll position puts `t`. `top` is where the section starts, `hold` how long it pins. */
export function holdProgress(scrollY: number, top: number, hold: number): number {
  if (scrollY < top) return Math.max((scrollY - top) / Math.max(top, 1), APART.approachStart);
  return Math.min((scrollY - top) / Math.max(hold, 1), 1);
}

/**
 * After the hold the page scrolls on and the board comes back together: the same function run
 * backward. `past` is how far the page has scrolled beyond the hold, `over` the distance the
 * closing takes. Returns the `t` to show: 1 at the end of the hold, down to the keycaps' start.
 */
export function closingProgress(past: number, over: number): number {
  const closed = Math.min(Math.max(past / Math.max(over, 1), 0), 1);
  // Exactly the start at the end, so the board is exactly whole.
  return closed >= 1 ? APART.layers[0].start : 1 + (APART.layers[0].start - 1) * closed;
}

/** Lift of each layer in millimetres, top layer first. Writes into and returns `out`. */
export function liftsAt(t: number, scale: number, out: number[]): number[] {
  for (let i = 0; i < LAYER_COUNT; i += 1) {
    const { start, end, lift } = APART.layers[i];
    out[i] = lift * scale * easeLayers(clamp01((t - start) / (end - start)));
  }
  return out;
}

/**
 * How far below the keycap layer's own lift the keys of `row` are at `t`, millimetres (0 or
 * less; row 0 is the back row and is never behind). Writes nothing: one number per row.
 */
export function rowLagAt(t: number, scale: number, row: number): number {
  const { start, end, lift } = APART.layers[0];
  const share = (at: number) => easeLayers(clamp01((at - start) / (end - start)));
  return lift * scale * (share(t - row * APART.rowLag) - share(t));
}

/** Which single line a tall screen shows: 0 for the keycaps to the last for the case, or -1 for none yet. */
export function currentLineAt(t: number): number {
  const turn = Math.floor((t - APART.lineAfter) / APART.lineEvery + 1e-9);
  return Math.min(Math.max(turn, -1), LINE_COUNT - 1);
}

/**
 * Opacity of each text line, top layer first, the case last. Writes into and returns `out`.
 *
 * On a wide screen each line fades in as its layer comes free, and stays. With `oneAtATime` (a
 * tall screen, where all lines share one place) exactly one line is on and the rest are off; the
 * stylesheet cross-fades between them in a fixed short time, so stopping the scroll anywhere
 * never leaves two lines half-shown on top of each other.
 */
export function lineOpacitiesAt(t: number, out: number[], oneAtATime = false): number[] {
  if (oneAtATime) {
    const current = currentLineAt(t);
    for (let i = 0; i < LINE_COUNT; i += 1) out[i] = i === current ? 1 : 0;
    return out;
  }
  const { from, over, caseFrom } = APART.lineLift;
  let lift = 0;
  for (let i = 0; i < LAYER_COUNT; i += 1) {
    const { start, end, lift: full } = APART.layers[i];
    lift = full * easeLayers(clamp01((t - start) / (end - start)));
    out[i] = clamp01((lift - from) / over);
  }
  out[LAYER_COUNT] = clamp01((lift - caseFrom) / over);
  return out;
}

/**
 * Opacity of the section's heading. It scrolls up into place across the canvas; it is kept
 * invisible on the way, where it would cross the board, and arrives as it reaches its place.
 */
export function headingOpacityAt(t: number): number {
  return clamp01((t + 0.15) / 0.15);
}

/**
 * How far open the stack is, 0..1: the top layer's share of its lift. The camera frames the stack
 * as tall as it currently is, so the picture is as large as it can be at every moment.
 */
export function openAt(t: number): number {
  const { start, end } = APART.layers[0];
  return easeLayers(clamp01((t - start) / (end - start)));
}

/**
 * The camera's two moves, in on the board and then round to the view of the stack, are one motion:
 * the first is still slowing as the second gathers speed, so the camera never rests between them
 * and never changes speed at a stroke. Measured before (degrees of turn for each hundredth of a
 * screen scrolled): steady at 0.08, a jump to 0.37 as the layers started, then 0.18 and falling.
 * That jump was the "hit" (owner's testing; animation review after the verdict round, D-139).
 *
 * How far the camera has moved in on the board, 0 (the first screen's view) to 1 (the close view).
 * It answers the first pixel of scroll at an even rate, and slows to rest over its last part.
 */
export function approachShareAt(t: number): number {
  const along = clamp01((t - APART.approachStart) / (APART.approachEnd - APART.approachStart));
  const knee = APART.approachKnee;
  // Even up to the knee, then slowing steadily to nothing: the two pieces meet at the same speed.
  const rate = 1 / (knee + (1 - knee) / 2);
  if (along <= knee) return rate * along;
  const left = (1 - along) / (1 - knee);
  return 1 - (rate * (1 - knee) * left * left) / 2;
}

/** How far the camera has gone from the close view (0) to the view of the whole stack (1). */
export function stackShareAt(t: number): number {
  const { from, to } = APART.stackView;
  // Before the section pins, a screen of scrolling is one whole unit of `t`; once pinned it is
  // two thirds of one (the hold is a screen and a half). Counted in screens, so the camera's speed
  // does not step at the pin.
  const screens = (at: number) => (at < 0 ? at : at * APART.holdScreens);
  return easeStackView(clamp01((screens(t) - screens(from)) / (screens(to) - screens(from))));
}
