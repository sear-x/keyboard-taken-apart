import { stepSpring, type SpringState } from '../motion/spring';
import { APART } from './timeline';

/** What to draw this frame. */
export interface ApartState {
  /** Position along the pull-apart, in holds (see timeline.ts). */
  t: number;
  /** Opacity of the whole board, 0..1. Below 1 only during the reduced-motion fade. */
  fade: number;
  /** Still changing: another frame is needed. */
  moving: boolean;
}

export interface Follow {
  /**
   * Move toward `target` (where the scroll position says we should be) by `seconds`.
   * Returns the same object every call.
   */
  step(target: number, seconds: number, calm: boolean): ApartState;
}

/**
 * The follower counts as arrived when what is left to travel is under a pixel on screen for the
 * fastest-moving thing in the picture (a thousandth of the hold), and it is all but stopped. After
 * one wheel notch that is about half a second; holding out for much finer than a pixel kept the
 * scene, and its shadow redraw, running for longer with nothing to see.
 */
const REST = { position: 1e-3, velocity: 2e-2 } as const;

/** Assembled, the camera at its settled view: the top of the page. */
export const TOGETHER: number = APART.approachStart;

/**
 * The page scrolls natively and at once; the picture follows it. Normally it follows on a spring,
 * which turns wheel notches into smooth movement, carries on from wherever it is when the scroll
 * reverses, and never holds the page back: a flick straight through the section simply arrives.
 *
 * With "reduce motion" nothing travels. There are two pictures, together and apart, and the board
 * fades out, changes, and fades back in when the scroll crosses from one to the other.
 */
export function createFollow(): Follow {
  const spring: SpringState = { position: TOGETHER, velocity: 0 };
  const state: ApartState = { t: TOGETHER, fade: 1, moving: false };
  let wasCalm = false;
  /** Reduced motion: the picture on screen, and the one the scroll position asks for. */
  let shownApart = false;
  let wantApart = false;

  return {
    step(target, seconds, calm) {
      if (calm !== wasCalm) {
        // The setting changed while the page was open: carry on from the picture on screen.
        if (calm) {
          shownApart = wantApart = spring.position > APART.calm.apartAbove;
        } else {
          spring.position = shownApart ? 1 : TOGETHER;
          spring.velocity = 0;
        }
        state.fade = 1;
        wasCalm = calm;
      }

      if (calm) {
        if (target > APART.calm.apartAbove) wantApart = true;
        else if (target < APART.calm.togetherBelow) wantApart = false;

        const step = seconds / APART.calm.fadeSeconds;
        if (shownApart !== wantApart) {
          state.fade = Math.max(state.fade - step, 0);
          if (state.fade === 0) shownApart = wantApart;
        } else if (state.fade < 1) {
          state.fade = Math.min(state.fade + step, 1);
        }
        state.t = shownApart ? 1 : TOGETHER;
        state.moving = shownApart !== wantApart || state.fade < 1;
        return state;
      }

      stepSpring(spring, target, APART.follow, seconds);
      if (Math.abs(spring.position - target) < REST.position && Math.abs(spring.velocity) < REST.velocity) {
        // Exactly on target, so "together" is exactly the board as it was.
        spring.position = target;
        spring.velocity = 0;
      }
      state.t = spring.position;
      state.fade = 1;
      state.moving = spring.position !== target;
      return state;
    },
  };
}
