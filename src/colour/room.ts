import type { Colourway } from '../keyboard/colourways';

/**
 * The room behind the board, and how the page changes with the colourway.
 *
 * The board changes colour behind a wave that spreads from the chosen chip. The page does the
 * same thing at the same moment: the new room is laid over the old one and shown only inside a
 * front that starts at the chip and spreads at the wave's own speed, flattened as the board is by
 * the camera's angle. Each block of text takes its new colours as that front reaches it. So the
 * page and the board are seen to change as one thing, from one place, in one direction.
 *
 * Every element given a `data-colourway` takes that colourway's colours (styles/tokens.css); this
 * file only decides who is given the name, and when.
 *
 * Part of the first script: no three.js here. The board supplies the wave's numbers (scene/hero.ts).
 */

/** The board's wave as it appears on screen. */
export interface RoomWave {
  /** CSS pixels per second the front travels, measured across the screen. */
  speed: number;
  /** How much slower it travels up and down the screen than across (the board is seen at an angle), 0..1. */
  squash: number;
  /** Seconds after the choice that the colour starts to turn where the wave begins. */
  delay: number;
}

/**
 * The front that best matches the board's wave. Each sample is a point of the board: how far it
 * is on screen from where the wave starts (across and down, CSS pixels) and how many seconds the
 * wave takes to reach it. The camera looks at the board at an angle and from close by, so no
 * single speed is exact; this is the flattened circle that passes closest to all the samples, so
 * the room's front crosses the board where the keys are turning. Null if the samples do not allow one.
 */
export function fitWave(samples: ReadonlyArray<readonly [dx: number, dy: number, seconds: number]>, delay: number): RoomWave | null {
  // Least squares for seconds² = a·dx² + b·dy².
  let xx = 0;
  let xy = 0;
  let yy = 0;
  let xt = 0;
  let yt = 0;
  for (const [dx, dy, seconds] of samples) {
    const x = dx * dx;
    const y = dy * dy;
    const t = seconds * seconds;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xt += x * t;
    yt += y * t;
  }
  const det = xx * yy - xy * xy;
  if (Math.abs(det) < 1e-9) return null;
  const a = (xt * yy - yt * xy) / det;
  const b = (yt * xx - xt * xy) / det;
  if (!(a > 0) || !(b > 0)) return null;
  return { speed: 1 / Math.sqrt(a), squash: Math.sqrt(a / b), delay };
}

export interface Room {
  /**
   * Change to `name`'s room. (x, y) is where the change was asked from, in CSS pixels. With `wave`
   * the new room spreads from there; without one (no board yet, or "reduce motion") it fades in.
   */
  set(name: Colourway, x: number, y: number, wave: RoomWave | null): void;
  dispose(): void;
}

/** How wide the front's soft edge is, pixels. */
const FEATHER = 160;
/** Pixels past the furthest corner the front runs, so its soft edge has left the screen when it ends. */
const OVERRUN = FEATHER + 20;
const FADE_MS = 200;
/** The blocks of text that change colour one by one as the front reaches them. Everything else follows the root. */
const BLOCKS = '.hero .eyebrow, .hero h1, .hero-note, .hero-hint, .colours, .apart-pin, .swap-words, .credit';

export function createRoom(backdrop: HTMLElement, initial: Colourway): Room {
  const root = document.documentElement;
  root.dataset.colourway = initial;
  backdrop.dataset.colourway = initial;
  let layer: HTMLElement | null = null;
  let running: Animation | null = null;
  let heading: Colourway = initial;
  let timers: number[] = [];
  const blocks = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(BLOCKS)];

  /** Whatever was arriving has arrived: the room, the root and every block carry the new name. */
  const settle = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    root.dataset.colourway = heading;
    backdrop.dataset.colourway = heading;
    for (const block of blocks()) block.dataset.colourway = heading;
    running?.cancel();
    running = null;
    layer?.remove();
    layer = null;
  };

  return {
    set(name, x, y, wave) {
      // A change of mind part-way: what was arriving is taken as arrived, and the new room spreads over it.
      settle();
      if (name === heading) return;
      heading = name;

      const next = document.createElement('div');
      next.className = 'room-wave';
      next.dataset.colourway = name;
      backdrop.append(next);
      layer = next;

      let animation: Animation;
      try {
        if (wave && wave.speed > 0) {
          const squash = Math.min(Math.max(wave.squash, 0.2), 1.2);
          // The front is soft; its middle is what the eye follows, and that runs half the soft
          // edge's width behind the front's outer line. It sets off that much sooner.
          const delay = Math.max(wave.delay - FEATHER / 2 / wave.speed, 0);
          /** How far the front has to travel to reach a point, measured the way it travels. */
          const distance = (px: number, py: number): number => Math.hypot(px - x, (py - y) / squash);
          const width = backdrop.clientWidth;
          const height = backdrop.clientHeight;
          const reach = Math.max(distance(0, 0), distance(width, 0), distance(0, height), distance(width, height)) + OVERRUN;
          const seconds = reach / wave.speed;
          next.style.setProperty('--wave-x', `${x}px`);
          next.style.setProperty('--wave-y', `${y}px`);
          next.style.setProperty('--wave-rx', `${reach}px`);
          next.style.setProperty('--wave-ry', `${reach * squash}px`);
          next.style.setProperty('--wave-feather', `${FEATHER}px`);
          animation = next.animate([{ '--wave': 0 }, { '--wave': 1 }] as Keyframe[], {
            duration: seconds * 1000,
            delay: delay * 1000,
            easing: 'linear',
            fill: 'both',
          });
          // Each block of text turns as the front reaches its middle; the root, half-way through.
          const turn = (element: HTMLElement, after: number): void => {
            timers.push(window.setTimeout(() => (element.dataset.colourway = name), (wave.delay + Math.min(after, seconds)) * 1000));
          };
          for (const block of blocks()) {
            const box = block.getBoundingClientRect();
            turn(block, distance(box.left + box.width / 2, box.top + box.height / 2) / wave.speed);
          }
          turn(root, seconds / 2);
        } else {
          next.toggleAttribute('data-plain', true);
          animation = next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out', fill: 'both' });
          root.dataset.colourway = name;
          for (const block of blocks()) block.dataset.colourway = name;
        }
      } catch {
        // A browser that cannot animate this simply shows the new room.
        settle();
        return;
      }
      running = animation;
      animation.finished.then(
        () => {
          if (running === animation) settle();
        },
        () => undefined,
      );
    },
    dispose() {
      settle();
    },
  };
}
