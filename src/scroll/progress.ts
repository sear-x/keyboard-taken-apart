import { closingProgress, holdProgress } from '../apart/timeline';

/**
 * Scroll position, read (never written) once per frame. The page always scrolls natively; the
 * scene only looks at where it is (DECISIONS.md D-003).
 *
 * A "hold" is a section that is taller than the screen with a block inside it that sticks to the
 * top: while the page scrolls through the extra height, that block stays put.
 */
export interface HoldScroll {
  /**
   * Position along the section (see apart/timeline.ts): -1 at the top of the page, 0 as the block
   * pins, 1 as it lets go, and back down from 1 as the page scrolls on past it.
   */
  progress(): number;
  /** Pixels the page has scrolled on past the end of the hold: how far the block has since moved up the screen. */
  past(): number;
  /** How far the board has closed up again after the hold, 0..1. */
  closing(): number;
  dispose(): void;
}

/** The board has closed up when the page is this share of a screen past the hold. */
const CLOSE_SHARE = 0.7;

/**
 * How far a section has come up into view, 0..1: 0 as its top edge reaches the bottom of the
 * screen, 1 when it fills the screen or the page ends. Read once per frame; sizes are measured only
 * when the layout changes.
 */
export interface EnterScroll {
  progress(): number;
  /** Pixels of scrolling left before the section has fully arrived. */
  remaining(): number;
  dispose(): void;
}

export function createEnterScroll(section: HTMLElement, onActivity: () => void): EnterScroll {
  let start = 0;
  let length = 1;
  const measure = () => {
    const top = section.getBoundingClientRect().top + window.scrollY;
    start = top - window.innerHeight;
    const end = Math.min(top, document.documentElement.scrollHeight - window.innerHeight);
    length = Math.max(end - start, 1);
    onActivity();
  };
  const observer = new ResizeObserver(measure);
  observer.observe(section);
  observer.observe(document.documentElement);
  window.addEventListener('scroll', onActivity, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  measure();
  return {
    progress: () => Math.min(Math.max((window.scrollY - start) / length, 0), 1),
    remaining: () => Math.min(Math.max(start + length - window.scrollY, 0), length),
    dispose() {
      observer.disconnect();
      window.removeEventListener('scroll', onActivity);
      window.removeEventListener('resize', measure);
    },
  };
}

export function createHoldScroll(section: HTMLElement, pinned: HTMLElement, onActivity: () => void): HoldScroll {
  let top = 0;
  let hold = 1;
  let closeOver = 1;
  // Sizes are measured when the layout changes, never inside a frame: reading them there would
  // make the browser lay the page out again in the middle of drawing.
  const measure = () => {
    top = section.getBoundingClientRect().top + window.scrollY;
    // The hold is as long as the section is taller than its pinned block, but never longer than
    // the page can actually scroll: on a phone with the address bar hidden the window is taller
    // than the block, and the last part of the hold would otherwise be out of reach.
    const reachable = document.documentElement.scrollHeight - window.innerHeight - top;
    hold = Math.max(Math.min(section.offsetHeight - pinned.offsetHeight, reachable), 1);
    // The board closes up again over most of the next screen, or of what is left of the page.
    closeOver = Math.max(Math.min(window.innerHeight, reachable - hold) * CLOSE_SHARE, 1);
    onActivity();
  };

  const observer = new ResizeObserver(measure);
  observer.observe(section);
  observer.observe(document.documentElement);
  window.addEventListener('scroll', onActivity, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  measure();

  return {
    progress: () => {
      const past = window.scrollY - top - hold;
      return past > 0 ? closingProgress(past, closeOver) : holdProgress(window.scrollY, top, hold);
    },
    past: () => Math.max(window.scrollY - top - hold, 0),
    closing: () => Math.min(Math.max((window.scrollY - top - hold) / closeOver, 0), 1),
    dispose() {
      observer.disconnect();
      window.removeEventListener('scroll', onActivity);
      window.removeEventListener('resize', measure);
    },
  };
}
