/**
 * The mouse or a finger on the on-screen keys (owner's round after M4, item 6; D-123).
 *
 * The canvas sits behind the page's text, so it never receives pointer events itself. This listens
 * on the window and asks the scene which key, if any, is under the point.
 *
 *  - A mouse resting on a key: that key is `hover` (only for a real mouse; a finger never hovers).
 *  - Pressing a key holds it down until the button or finger lifts. The press is reported at once,
 *    on the way down, not when it is let go.
 *  - A finger that turns out to be scrolling the page: the browser says so (the touch is
 *    cancelled), and the key is let go with no `tap`. The page always scrolls; nothing here ever
 *    stops a touch from doing that.
 *  - `tapped`: a finger's press that ended on the spot, which is what counts as a deliberate tap.
 *    A mouse press is deliberate from the start and is reported as `clicked`, on the way down.
 * Text on the page stays selectable; a drag that starts on a key does not select it.
 */
export interface PointerFrame {
  /** Keys a finger or pen has just come down on. */
  pressed: readonly number[];
  /** Keys the mouse button has just gone down on. */
  clicked: readonly number[];
  released: readonly number[];
  tapped: readonly number[];
}

export interface BoardPointer {
  /** Call once per frame. The returned object and its arrays are reused. */
  sample(): PointerFrame;
  /** The key the mouse rests on, or -1. */
  readonly hover: number;
  /** The camera or the board has moved: look again at what is under a resting mouse. */
  refresh(): void;
  dispose(): void;
}

/** A press that moves further than this, in pixels, was not a tap. */
const TAP_SLOP = 10;
/**
 * What is the page's own: its controls. Its text stays selectable everywhere except where a key
 * lies under it: a block of text is a wide box, and on a small window it lies
 * over part of the board, where a click is plainly meant for the key (owner's testing after M4,
 * items 7 and 8).
 */
const CONTROLS = 'a, button, input, label, select, textarea, summary, [contenteditable]';

export function createBoardPointer(pick: (x: number, y: number) => number, onActivity: () => void): BoardPointer {
  const root = document.documentElement;
  const canHover = matchMedia('(hover: hover) and (pointer: fine)');
  const pressed: number[] = [];
  const released: number[] = [];
  const tapped: number[] = [];
  const clicked: number[] = [];
  const out: number[][] = [[], [], [], []];
  const frame: PointerFrame = { pressed: out[0], released: out[1], tapped: out[2], clicked: out[3] };
  /** Pointers that are holding a key down. */
  const holding = new Map<number, { index: number; x: number; y: number }>();
  let hover = -1;
  let mouseX = -1;
  let mouseY = -1;

  /** The key under the point, or -1 if there is none or the page has the point. */
  const keyAt = (target: EventTarget | null, x: number, y: number): number => {
    if (target instanceof Element && target.closest(CONTROLS) !== null) return -1;
    return pick(x, y);
  };
  const setHover = (index: number): void => {
    if (index === hover) return;
    hover = index;
    // The cursor is set by a rule in base.css; only the attribute is written, and only on change.
    root.toggleAttribute('data-over-key', index >= 0);
    onActivity();
  };

  const move = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || !canHover.matches) return;
    mouseX = event.clientX;
    mouseY = event.clientY;
    setHover(keyAt(event.target, mouseX, mouseY));
  };
  const down = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const index = keyAt(event.target, event.clientX, event.clientY);
    if (index < 0) return;
    // A mouse press on a key must not start selecting the page's text. A touch is left alone, so
    // the browser can still turn it into a scroll.
    if (event.pointerType === 'mouse') event.preventDefault();
    holding.set(event.pointerId, { index, x: event.clientX, y: event.clientY });
    (event.pointerType === 'mouse' ? clicked : pressed).push(index);
    onActivity();
  };
  const end = (event: PointerEvent, cancelled: boolean): void => {
    const held = holding.get(event.pointerId);
    if (!held) return;
    holding.delete(event.pointerId);
    released.push(held.index);
    if (!cancelled && event.pointerType !== 'mouse' && Math.hypot(event.clientX - held.x, event.clientY - held.y) <= TAP_SLOP) tapped.push(held.index);
    onActivity();
  };
  const up = (event: PointerEvent): void => end(event, false);
  const cancel = (event: PointerEvent): void => end(event, true);
  const letGo = (): void => {
    for (const held of holding.values()) released.push(held.index);
    holding.clear();
    setHover(-1);
    onActivity();
  };
  const leave = (): void => {
    mouseX = mouseY = -1;
    setHover(-1);
  };

  const passive = { passive: true } as const;
  window.addEventListener('pointermove', move, passive);
  window.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up, passive);
  window.addEventListener('pointercancel', cancel, passive);
  window.addEventListener('blur', letGo, passive);
  root.addEventListener('pointerleave', leave, passive);

  return {
    sample() {
      for (let i = 0; i < 4; i += 1) out[i].length = 0;
      out[0].push(...pressed);
      out[1].push(...released);
      out[2].push(...tapped);
      out[3].push(...clicked);
      pressed.length = released.length = tapped.length = clicked.length = 0;
      return frame;
    },
    get hover() {
      return hover;
    },
    refresh() {
      if (mouseX >= 0 && holding.size === 0) setHover(pick(mouseX, mouseY));
    },
    dispose() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', letGo);
      root.removeEventListener('pointerleave', leave);
      root.removeAttribute('data-over-key');
    },
  };
}
