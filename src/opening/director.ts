import type { Clock } from '../app/clock';
import { prefersReducedMotion } from '../app/reduced-motion';
import { buildsInBackground } from '../app/shader-build';
import type { Surface } from '../app/surface';
import { BOARD_HEIGHT, CASE_HALF } from '../keyboard/shape';
import type { Look } from '../look/variants';
import type { Hero, OverlayHook } from '../scene/hero';
import { solveStops, type CameraStop } from '../scene/sections';
import { createSolvedView, isPortrait, openingPose, poseFor, type Subject } from '../scene/view';
import { setFill } from './fill';
import { createOutline, type Outline } from './outline-gl';
import { openingAt, settledOpening, FRONT_START, OPENING } from './timeline';

/**
 * Runs each frame from the very first one: before the solid board exists it draws the opening's
 * lines alone; once the board is built it draws the board and lays the lines over it; when the
 * opening is over it is just the board.
 *
 * One clock, one camera calculation and one line-drawing routine serve all three stages, so there
 * is nothing to line up at the moment three.js takes over.
 *
 * The drawing moves from its first frame and is never held (owner's round after M4, item 3;
 * DECISIONS.md D-124, which reverses D-069's hold). The solid board is built meanwhile, on the
 * same thread, in pieces short enough to fit between frames (scene/hero.ts). Two things keep
 * what stutter is left from showing:
 *  - the opening has its own time, which never advances by more than a thirtieth of a second per
 *    frame. A piece of work that takes longer makes the drawing a moment late; it never makes it
 *    jump ahead to catch up;
 *  - the camera drifts in from the first frame, so there is always something moving.
 *
 * One kind of browser cannot build the board's shaders while anything is drawn to the canvas
 * (Firefox; app/shader-build.ts). There the whole drawing is put on the canvas on the first frame
 * and nothing more is drawn until the board is ready. What the visitor sees meanwhile is the
 * drawing being uncovered from left to right, by a clip on the canvas element, which needs no
 * drawing and moves no pixel of the picture (D-137: growing the canvas instead made its thin lines
 * shimmer for seconds, which the owner saw as shaking). The uncovering slows as it goes and never
 * quite finishes until the board is ready, so there is no moment at which it has stopped. The
 * opening's own time stands still meanwhile, so the camera is exactly where the drawing left it
 * when the board fills in, and its turn to the three-quarter view happens with the fill.
 */
export interface Director {
  /** Update and draw one frame. Returns true while anything is still moving. */
  frame(clock: Clock): boolean;
  /** The solid board is built and can be drawn from the next frame. */
  attach(hero: Hero): void;
  /** Filled in by the scene: called after every plain-WebGL drawing (see scene/hero.ts). */
  overlay: OverlayHook;
}

export interface DirectorOptions {
  surface: Surface;
  look: Look;
  /** The page's text colour, 0..1 sRGB: the lines are drawn in it. */
  ink: [number, number, number];
  /** Called once, when the solid board starts to show: keys pressed from now on can be seen. */
  onFilling(): void;
  /** Called once, when the board is fully solid. */
  onFilled(): void;
}

/** The most the opening's own time moves on in one frame, seconds. */
const OPENING_STEP = 1 / 30;

const SUBJECT: Subject = { halfWidth: CASE_HALF.width, halfDepth: CASE_HALF.depth, height: BOARD_HEIGHT };
const NO_STOPS: readonly CameraStop[] = [];
/** A band so wide that the fill is the same everywhere: a plain fade (as in opening/timeline.ts). */
const FADE_BAND = 1000;

export function createDirector({ surface, look, ink, onFilling, onFilled }: DirectorOptions): Director {
  const { gl, canvas, size } = surface;
  const view = createSolvedView();
  /** False where nothing may be drawn while the board's shaders build: the camera's turn waits for the board. */
  const turnEarly = buildsInBackground(gl);
  /** Nothing is drawn to the canvas while this is set. */
  let quietFrom: { frames: number } | null = null;
  /** Where nothing may be drawn while the shaders build: how much of the drawing is uncovered, 0..1, and for how long it has been going. */
  let uncovered = 0;
  let uncovering = 0;
  let whenDrawn: Array<() => void> = [];
  let drawn = false;
  const overlay: OverlayHook = {
    afterDraw: () => {},
    quiet: () => {
      // Already complete (or no drawing at all, and perhaps no frame running to say so).
      if (drawn || !playing) {
        quietFrom = { frames: 2 };
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        whenDrawn.push(resolve);
      });
    },
    resume: () => {
      whenDrawn = [];
      if (!quietFrom) return;
      quietFrom = null;
    },
  };

  let outline: Outline | null = look.opening ? createOutline(gl, ink, CASE_HALF.width) : null;
  /** The opening is still running. It outlives the lines: the camera settles after they have gone. */
  let playing = look.opening;
  /**
   * Read once. If the visitor changes the setting half-way through, the opening finishes the way
   * it started; flipping it mid-fade pulled the board back out (M2 review, finding 14).
   */
  const calm = prefersReducedMotion();
  /** The drawing is uncovered by a clip, not drawn by the pen (see above). */
  const byClip = !turnEarly && playing && !calm;
  const UNCOVER = { start: 0.12, seconds: 0.9, finish: 0.08, slant: 5 };
  const clip = (): void => {
    if (uncovered >= 1) {
      canvas.style.clipPath = '';
      return;
    }
    // A slanted edge, leaning the way the board does, from just off the left to just off the right.
    const x = -UNCOVER.slant + uncovered * (100 + 2 * UNCOVER.slant);
    canvas.style.clipPath = `polygon(0 0, ${(x + UNCOVER.slant).toFixed(2)}% 0, ${(x - UNCOVER.slant).toFixed(2)}% 100%, 0 100%)`;
  };

  let hero: Hero | null = null;
  /** The opening's own time (see above), and the moment on it at which the board was first shown. */
  let time = byClip ? OPENING.drawSeconds : 0;
  let started = false;
  let readyAt: number | null = null;
  let filling = false;
  let filled = false;
  let aspect = 1;
  let warmed = 0;

  surface.onResize((width, height) => {
    aspect = width / Math.max(height, 1);
  });
  surface.onRestore(() => outline?.restore());

  return {
    overlay,
    attach(built) {
      hero = built;
    },
    frame(clock) {
      // The first frame is time zero: the pen starts on it.
      // Where the drawing is uncovered by a clip, the opening's time waits for the board.
      if (started) {
        if (!byClip || readyAt !== null) time += Math.min(clock.delta, OPENING_STEP);
      } else {
        started = true;
        performance.mark('pen-start');
      }

      // The board joins on a frame boundary: first drawn unseen, a part at a time, then the fill
      // is counted from the frame after.
      const joining = hero !== null && clock.time >= look.handover;
      if (joining && readyAt === null && (!playing || warmed >= hero!.warmFrames)) readyAt = time;
      const drawBoard = joining;
      if (drawBoard && readyAt === null) warmed += 1;

      const state = playing ? openingAt(time, 0, readyAt, calm, turnEarly ? undefined : readyAt) : settledOpening();
      if (state.done) playing = false;

      // "Pull it apart" follows the scroll position once the board is solid. It moves the camera
      // as well as the layers, so it is read before the view is solved.
      const live = drawBoard && look.view === 'hero';
      const fade = live ? hero!.step(clock, state.filled, aspect) : 1;
      // The camera starts with the opening and is handed down the page, section by section.
      solveStops(
        openingPose(poseFor(look.view, aspect, SUBJECT), state.settle, !isPortrait(aspect), state.push),
        SUBJECT,
        live ? hero!.stops : NO_STOPS,
        aspect,
        view,
      );
      // With "reduce motion" the board fades out and back in between its two pictures.
      if (fade < 1) setFill(fade * FADE_BAND, FADE_BAND);
      else setFill(state.fillFront, state.fillBand);

      let moving = false;
      if (drawBoard) moving = hero!.frame(clock, view);

      if (byClip && uncovered < 1) {
        const step = Math.min(clock.delta, OPENING_STEP);
        if (readyAt === null) {
          // Quick at first, then ever slower: it is still moving however long the board takes.
          uncovering += step;
          uncovered = UNCOVER.start + (0.97 - UNCOVER.start) * (1 - Math.exp(-uncovering / UNCOVER.seconds));
        } else {
          // The board is ready: the rest is uncovered quickly at first and slowing, done in about a
          // quarter of a second. (It ran at one even speed and stopped dead: animation review, D-139.)
          uncovered = Math.min(uncovered + (1.02 - uncovered) * (1 - Math.exp(-step / UNCOVER.finish)), 1);
        }
        clip();
      }
      if (quietFrom) {
        // Nothing may be drawn.
        // The last drawn frame has to reach the screen before anything is asked of the graphics
        // card, or it waits behind what is asked: so those waiting are told two frames later.
        quietFrom.frames += 1;
        if (quietFrom.frames === 2) for (const resolve of whenDrawn.splice(0)) resolve();
        return true;
      }

      if (outline) {
        // Once the board is solid every line has faded out, so the lines are not drawn again, even
        // though the camera may still be settling.
        if (state.filled) {
          outline.dispose();
          outline = null;
        } else {
          outline.draw(
            {
              view,
              width: canvas.width,
              height: canvas.height,
              pixelRatio: size.pixelRatio,
              pen: state.pen,
              opacity: state.lines,
              fillFront: state.fillFront,
              fillBand: state.fillBand,
            },
            !drawBoard,
          );
          overlay.afterDraw();
        }
      }

      // The drawing is complete (or there is none): whoever was waiting for that may go on, and
      // from the next frame nothing is drawn until they say so.
      if (!drawn && (!playing || state.pen >= 1)) drawn = true;
      if (drawn && whenDrawn.length > 0 && !drawBoard) {
        quietFrom = { frames: 0 };
      }

      // Told when the board actually starts to show, not when it is merely ready: until then the
      // page's line about typing would be promising something that cannot be seen.
      if (!filling && (!playing || (readyAt !== null && state.fillFront > FRONT_START))) {
        filling = true;
        onFilling();
      }
      if (state.filled && !filled) {
        filled = true;
        onFilled();
      }

      // A finished drawing waiting for the board has nothing to draw: the loop rests until
      // `attach` wakes it. A board that is here but not yet joined keeps it running.
      const waitingToJoin = hero !== null && readyAt === null && playing;
      return moving || state.moving || waitingToJoin || (byClip && uncovered < 1);
    },
  };
}
