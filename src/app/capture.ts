import type { Loop } from './loop';
import { REVIEW } from './review';

/**
 * Review capture hook. With `?capture` in the address the page does not animate on its own;
 * scripts/capture steps it one frame at a time through `window.__capture`.
 */
export interface CaptureApi {
  /** Advance `frames` frames of `seconds` each, drawing every one. */
  step(seconds: number, frames?: number): void;
}

declare global {
  interface Window {
    __capture?: CaptureApi;
  }
}

export function isCapture(): boolean {
  // Review builds only: in the real site `?capture` does nothing.
  return REVIEW && new URLSearchParams(location.search).has('capture');
}

/**
 * CSS transitions and animations normally run on the browser's own clock. The capture script
 * freezes that clock, and here every running one is moved forward by the same step as the scene,
 * so page text and 3D stay in step in the recorded clip.
 */
function advanceCssAnimations(milliseconds: number): void {
  for (const animation of document.getAnimations()) {
    animation.pause();
    const time = Number(animation.currentTime ?? 0) + milliseconds;
    const end = Number(animation.effect?.getComputedTiming().endTime ?? Infinity);
    if (time >= end) animation.finish();
    else animation.currentTime = time;
  }
}

export function installCapture(loop: Loop): void {
  window.__capture = {
    step(seconds, frames = 1) {
      for (let i = 0; i < frames; i += 1) {
        advanceCssAnimations(seconds * 1000);
        loop.step(seconds);
      }
    },
  };
}
