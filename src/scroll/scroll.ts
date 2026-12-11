import Lenis from 'lenis';

export interface Scroll {
  /** Advance the smoothing. Call once per frame with the frame's time. */
  update(milliseconds: number): void;
  /** How far down the page the smoothed scroll is, 0 at the top to 1 at the bottom. */
  progress(): number;
  /** How quickly the smoothed position catches the real one, 0..1 per frame. */
  setCatchUp(amount: number): void;
  /** Tell the scroller the page's height changed. */
  remeasure(): void;
}

/**
 * Smoothed scrolling: the wheel's steps are turned into one continuous glide, which is what the
 * camera follows. Touch scrolling is left to the phone, which is already smooth.
 */
export function createScroll(): Scroll {
  const lenis = new Lenis({ autoRaf: false, lerp: 0.09 });
  return {
    update: (milliseconds) => lenis.raf(milliseconds),
    progress: () => (lenis.limit > 0 ? Math.min(Math.max(lenis.scroll / lenis.limit, 0), 1) : 0),
    setCatchUp(amount) {
      lenis.options.lerp = amount;
    },
    remeasure: () => lenis.resize(),
  };
}
