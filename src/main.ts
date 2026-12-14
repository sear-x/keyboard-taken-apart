import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/type.css';
import './styles/apart.css';

import './styles/colours.css';
import './styles/swap.css';
import './styles/inside.css';
import './styles/small-screen.css';


import { installCapture, isCapture } from './app/capture';
import { startLoop } from './app/loop';
import { onReducedMotionChange } from './app/reduced-motion';
import './app/review';
import { showSmallScreenInstead } from './app/small-screen';

import { FrameStats } from './app/stats';
import { createSurface } from './app/surface';
import { nextFrame, noPause } from './app/yield';
import { createPicker } from './colour/picker';
import { createRoom } from './colour/room';
import { createKeyInput } from './input/keys';
import type { Colourway } from './keyboard/colourways';
import { readLook } from './look/variants';
import { createDirector } from './opening/director';
import type { Hero } from './scene/hero';
import { fadeFirstScreen } from './scroll/first-screen';

/**
 * The first script. It is small on purpose: it puts the opening's line drawing on screen with a
 * few lines of plain WebGL, and only then fetches three.js and builds the solid board
 * (DECISIONS.md D-030). Nothing in this file or in what it imports directly may import three.js.
 */

/** "rgb(23, 25, 27)" to [0.09, 0.098, 0.106]. */
function readInk(): [number, number, number] {
  const parts = getComputedStyle(document.documentElement).color.match(/[\d.]+/g) ?? ['23', '25', '27'];
  return [Number(parts[0]) / 255, Number(parts[1]) / 255, Number(parts[2]) / 255];
}

function start(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#stage');
  if (!canvas) return;
  const root = document.documentElement;

  const look = readLook();
  root.dataset.page = look.page;
  root.dataset.view = look.view;

  const capture = isCapture();
  const surface = createSurface(canvas, capture);
  if (!surface) {
    // No WebGL: the canvas is removed and the page text stands on its own (see base.css).
    root.dataset.stage = 'none';
    return;
  }

  // With a canvas, "pull it apart" is a section the page scrolls through while the board separates;
  // without one it is a plain list (see apart.css).
  root.dataset.apart = 'live';
  fadeFirstScreen();

  // The line about typing and the colour choices wait for the board to start showing (see base.css).
  root.dataset.opening = look.opening ? 'running' : 'off';
  const boardShowing = () => root.dataset.opening !== 'running';

  // Everything that listens to the page is undone when the page goes (or the board fails).
  const undo: Array<() => void> = [];

  // The loop is created after the director, but input needs to wake it; this bridges the two.
  let wake = () => {};
  // In capture the script steps every frame itself, so a key event must not draw one of its own.
  // Space is kept from scrolling only once the board is showing and can answer it.
  const keys = createKeyInput(() => {
    if (!capture) wake();
  }, boardShowing);
  undo.push(() => keys.dispose());

  const director = createDirector({
    surface,
    look,
    ink: readInk(),
    onFilling() {
      if (root.dataset.opening === 'running') root.dataset.opening = 'filling';
      performance.mark('board-showing');
    },
    onFilled() {
      root.dataset.opening = 'done';
      performance.mark('board-solid');
    },
  });

  // The colour choices. A choice made before the board exists is what the board is built in.
  let hero: Hero | null = null;
  let colourway: Colourway = look.caps;
  // Each colourway brings its own room. The text's colours follow the root; the room itself
  // changes behind a front in step with the wave on the board (styles/tokens.css, colour/room.ts).
  root.dataset.colourway = colourway;
  const backdrop = document.querySelector<HTMLElement>('.backdrop');
  const room = backdrop ? createRoom(backdrop, colourway) : null;
  if (room) undo.push(() => room.dispose());
  // The choices are offered twice: on the first screen, and again on the last, where the page
  // comes back to the board as it began. Choosing in one shows in the other.
  if (look.view === 'hero') {
    const pickers = [...document.querySelectorAll<HTMLElement>('.colours')].map((host, place) =>
      createPicker(host, colourway, `colourway-${place}`, (name, x, y) => {
        colourway = name;
        for (const other of pickers) other.show(name);
        const wave = hero?.setColourway(name, x, y, true) ?? null;
        if (room) room.set(name, x, y, wave);
        else root.dataset.colourway = name;
      }),
    );
    undo.push(() => pickers.forEach((picker) => picker.dispose()));
  }

  // Frame timing is recorded only where something reads it: review builds, and the speed
  // measurement, which asks with `?stats`. A visitor's page keeps no such record.
  const stats = __REVIEW__ || new URLSearchParams(location.search).has('stats') ? new FrameStats() : null;
  if (stats) window.__stats = stats;

  let first = true;
  const loop = startLoop(
    (clock) => {
      const moving = director.frame(clock);
      if (first) {
        first = false;
        performance.mark('first-frame-drawn');
        // The callback after this one runs once the browser has put that frame on screen.
        requestAnimationFrame(() => performance.mark('first-frame-shown'));
      }
      return moving;
    },
    capture,
    stats,
  );

  wake = capture ? loop.redraw : loop.invalidate;
  // The framing sliders: dev server only, never in the real site (app/tune.ts).
  if (__REVIEW__ && !capture) void import('./app/tune').then((tune) => tune.openFramingPanel(() => wake()));
  undo.push(() => loop.stop());
  // A new canvas size clears the canvas, so the new frame is drawn at once, before the browser can
  // show the empty one (M2 review, finding 16).
  surface.onResized(() => loop.redraw());
  // After the context comes back, draw on the next frame: three.js has its own repairs to do first.
  surface.onRestore(() => loop.invalidate());
  undo.push(onReducedMotionChange(() => loop.invalidate()));

  // The heavy part, fetched and built while the drawing is already on screen and moving: the
  // build stops between its pieces to let a frame be drawn (scene/hero.ts). Capture steps time
  // itself and wants no pauses.
  const buildBoard = async (): Promise<void> => {
    const { createHero } = await loadBoardCode();
    performance.mark('board-code');
    const built = await createHero(surface, keys, look, colourway, () => wake(), capture ? noPause : nextFrame, director.overlay);
    undo.push(() => built.dispose());
    await built.drawable;
    // A colour chosen while the board was being built.
    if (colourway !== look.caps) built.setColourway(colourway, 0, 0, false);
    hero = built;
    director.attach(built);
    wake();
    // Review capture waits for the legend font and any comparison option before taking pictures.
    if (__REVIEW__ && capture) void built.ready.then(() => installCapture(loop));
  };

  buildBoard().catch((error: unknown) => {
    // The drawing stays as it is: a complete picture, with the page text beside it. Nothing will
    // pull apart or change colour, so those parts of the page go back to plain text.
    delete root.dataset.apart;
    root.dataset.opening = 'off';
    for (const picker of document.querySelectorAll('.colours')) picker.setAttribute('hidden', '');
    console.error('The 3D board could not be built.', error);
  });

  // The page is going for good (not into the back-forward cache): stop listening, give back the graphics memory.
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    for (const step of undo.splice(0).reverse()) step();
  });
}

/** Waits before each further try, if the connection does not announce it is back first. */
const RETRY_AFTER_MS = [4000, 10000, 20000];

/**
 * Fetch the board's code. A dropped connection at the wrong moment should not leave the visitor
 * with the drawing for good, so a failed fetch is tried again: when the browser says it is back
 * online, or after a few seconds, three more times in all (M2 review, finding 12; one retry left
 * a second failure stranded).
 */
async function loadBoardCode(): Promise<typeof import('./scene/hero')> {
  try {
    return await import('./scene/hero');
  } catch (first) {
    let last: unknown = first;
    for (const wait of RETRY_AFTER_MS) {
      await new Promise<void>((resolve) => {
        window.addEventListener('online', () => resolve(), { once: true });
        setTimeout(resolve, wait);
      });
      try {
        // Firefox and Safari remember a failed module and fail it again at once from memory, so a
        // retry asks for the same file under a fresh address. The address comes from the preload
        // link the build puts in the page (vite.config.ts); the dev server has none and needs none.
        const link = document.querySelector<HTMLLinkElement>('link[rel="modulepreload"][fetchpriority="low"]');
        if (link) return (await import(/* @vite-ignore */ `${link.href}?retry=${Date.now()}`)) as typeof import('./scene/hero');
        return await import('./scene/hero');
      } catch (error) {
        last = error;
      }
    }
    throw last;
  }
}

// A reload begins at the beginning: the page is one story told by scrolling, and coming back in
// half-way down (where the browser would put it) starts it in the middle.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);
// A phone or touch tablet gets a screen saying to open the site on a computer; nothing else starts.
if (showSmallScreenInstead()) {
  const where = document.querySelector('.small-screen-where');
  if (where) where.textContent = (location.host + location.pathname).replace(/\/$/, '');
} else {
  start();
}
