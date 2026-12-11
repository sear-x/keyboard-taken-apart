import { keyIndexForCode } from '../keyboard/layout';
import { KeyQueue, type KeyFrame } from './key-queue';
import { spaceIsForTheBoard } from './space';

/**
 * Real key presses, collected between frames and handed over once per frame.
 *
 * One key is ever cancelled, in one place: Space, while the first screen (the board at rest) is in
 * view, and on the last screen, where every key pulls its switch out. There the page says to type,
 * and a space that threw the page a screen down in the middle of a typed sentence broke that promise. Everywhere else Space scrolls as normal, and the
 * wheel, touch, the arrows, Page Down and End always scroll; Tab always moves focus
 * (DECISIONS.md D-028 and D-089). Keys are matched by physical position, so any language layout works.
 */
export type { KeyFrame };

export interface KeyInput {
  /** Call once at the start of each frame. The returned object is reused. */
  sample(): KeyFrame;
  dispose(): void;
}

/** Apple keyboards report Caps Lock as key-down when the light goes on and key-up when it goes off. */
const APPLE = /Mac|iPhone|iPad/.test(navigator.platform);

/** Space belongs to a control that has focus (a button, a link, a text field), not to the board. */
function inControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('a, button, input, select, textarea, summary, [contenteditable], [tabindex]') !== null;
}

export function createKeyInput(
  onActivity: () => void,
  live: () => boolean = () => true,
  everyKey: () => boolean = () => false,
): KeyInput {
  const queue = new KeyQueue();
  const changed = (did: boolean) => {
    if (did) onActivity();
  };

  const down = (event: KeyboardEvent) => {
    if (
      event.code === 'Space' &&
      live() &&
      spaceIsForTheBoard(
        // Where every key belongs to the board (the last screen), Space does too.
        everyKey() ? 0 : window.scrollY,
        window.innerHeight,
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey,
        inControl(event.target),
      )
    ) {
      // Held down, the repeats would scroll too.
      event.preventDefault();
    }
    if (event.repeat) return; // auto-repeat is the computer's doing, not the finger's
    const index = keyIndexForCode(event.code);
    if (index < 0) return;
    if (APPLE && event.code === 'CapsLock') changed(queue.tap(index));
    else changed(queue.down(index));
  };
  const up = (event: KeyboardEvent) => {
    // On a Mac, a key pressed while Cmd is held never reports its own release. When Cmd comes up,
    // let everything go, so no on-screen key is left stuck down.
    if (event.key === 'Meta') {
      changed(queue.releaseAll());
      return;
    }
    const index = keyIndexForCode(event.code);
    if (index < 0) return;
    if (APPLE && event.code === 'CapsLock') changed(queue.tap(index));
    else changed(queue.up(index));
  };
  // When the window loses focus the key-up never arrives. Let everything go.
  const releaseAll = () => changed(queue.releaseAll());
  const hidden = () => {
    if (document.hidden) releaseAll();
  };

  const passive = { passive: true } as const;
  // Not passive: this is the one listener that may cancel a key (Space, above).
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up, passive);
  window.addEventListener('blur', releaseAll, passive);
  document.addEventListener('visibilitychange', hidden, passive);

  return {
    sample: () => queue.sample(),
    dispose() {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', hidden);
    },
  };
}
