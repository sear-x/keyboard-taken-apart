import type { Clock } from '../app/clock';
import { prefersReducedMotion } from '../app/reduced-motion';
import type { Keyboard } from '../keyboard/keyboard';
import { CapMove } from '../keyboard/keycaps';
import { KEYS } from '../keyboard/layout';
import { BOARD_HEIGHT, CASE_HALF } from '../keyboard/shape';
import type { LightRig } from '../lighting/light-rig';
import { KEY_SHADOW } from '../lighting/studio';
import { easeInOutSine } from '../motion/easing';
import { stepSpring, type SpringConfig, type SpringState } from '../motion/spring';
import type { Raised } from '../scene/pick';
import type { CameraStop, Section } from '../scene/sections';
import { swapPose, type Pose, type SolvedView, type Subject } from '../scene/view';
import { createEnterScroll } from '../scroll/progress';

/**
 * "Every switch pulls out" (owner's round after M4, item 1; DECISIONS.md D-120).
 *
 * What it shows: on this board the switches are not soldered. Each pushes through the plate into
 * a socket on the circuit board, held by two metal legs, and can be pulled straight out.
 *
 * One action, one result: press a key (or click or tap it) and that key's cap and switch come up
 * out of the board, the cap clear of the switch so the switch can be seen, leaving the empty
 * square in the plate. Press it again and it goes back in. Nothing else happens.
 *
 * How it moves: the cap leads and the switch follows a moment later; going back, the switch
 * seats first and the cap comes down onto it. Both are springs, so a second press half-way
 * through simply turns them round from where they are. The camera stays where it is. At most three switches are out at once. With "reduce motion" the parts still travel (it is the whole point of
 * the section) but without the lag between them, the overshoot or the camera move.
 */
export const SWAP = {
  /** Millimetres the switch comes up: its legs end well clear of the plate. */
  switchPull: 24,
  /** Millimetres the cap comes up: clear of the top of the switch's stem. */
  capPull: 44,
  /** Seconds the second part waits for the first. */
  lag: 0.07,
  /** Pulled out by hand: quick, with a trace of overshoot at the top. */
  out: { stiffness: 420, damping: 30 } satisfies SpringConfig,
  /** Pushed home: it arrives and stops. */
  home: { stiffness: 520, damping: 46 } satisfies SpringConfig,
  calm: { stiffness: 900, damping: 60 } satisfies SpringConfig,
  // The camera does not answer a pulled switch at all. It used to come in toward the key, which
  // swung the whole board when a key near an edge was clicked; the view here already has room
  // above the board for the parts that stand out of it (owner's testing after M4, item 10).
  /**
   * Switches pull out once the section has been reached: this far into view (0..1), just after
   * the board above has closed (that takes the first 0.7). Before that a key only presses. It was 0.85, which left a visitor a little short of the
   * bottom reading "press a key" over a board that would not answer (owner's testing; D-137).
   */
  liveFrom: 0.88,
  /** The share of the way in over which the hint, button and status line fade in, ending at liveFrom. */
  controls: 0.07,
  /**
   * Scrolling back up, every pulled part is home by here, however fast the page moves: this is
   * where the board above starts to come apart (CLOSE_SHARE in scroll/progress.ts). Between
   * `liveFrom` and here the page itself pushes the parts down; the springs alone could be
   * outrun, and left a keycap hanging over the opening board.
   */
  homeBy: 0.7,
  /**
   * The words fade in between these two points of the way in. They are fixed to the screen where
   * they rest (swap.css), so they never ride across the board, and they do not need the page to be
   * at its very end. They used to show only within a few pixels of the end: a fast scroll showed
   * them late, and anything that left the page a little short of its end (a browser's menu bar
   * coming and going changes the window's height) took every word off the screen.
   */
  words: [0.74, 0.86],
  /**
   * How many switches can be out at once. Pulling one more puts the oldest back. Three is enough
   * to show that any key will do, and few enough that the board stays readable and each lifted
   * part can still be told from its neighbours (owner's testing after M4, item 9).
   */
  most: 3,
  /** The camera has arrived when the section is this far in. */
  cameraBy: 0.99,
} as const;

const REST = { position: 0.02, velocity: 0.5 } as const;

interface Pulled {
  out: boolean;
  /** Seconds since it was last pressed. */
  since: number;
  cap: SpringState;
  body: SpringState;
}

export interface SwapSection extends Section {
  /** The section has been reached: a key press here pulls a switch instead of pressing the key. */
  readonly live: boolean;
  /** Pull key `index`'s switch out, or put it back. */
  toggle(index: number): void;
  /** Keys standing above the board, with how far their caps and switches stand, for finding them under the pointer. */
  readonly raised: ReadonlyMap<number, Raised>;
  /**
   * The close-up further down the page takes one key over (inside/section.ts): the one pulled
   * last, or the one the button would pull. Every other switch goes back. Returns the key and how
   * its cap and switch stand, in millimetres.
   */
  take(): { index: number; cap: number; body: number; out: boolean };
  /** The close-up hands that key back, as it stood. */
  give(index: number, out: boolean, cap: number, body: number): void;
  /** How far the page has gone on to the close-up, 0..1: this screen's words fade with it, and its keys stop pulling. */
  setAway(amount: number): void;
}

export interface SwapOptions {
  keyboard: Keyboard;
  rig: LightRig;
  /** The section's element on the page (`.swap`). */
  element: HTMLElement;
  /** The board is whole: every layer is back in the case. */
  whole(): boolean;
  requestFrame: () => void;
}

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

/** What a key is called in a sentence. */
function keyName(index: number): string {
  const { legend, code } = KEYS[index];
  if (code === 'Space') return 'space bar';
  return Array.isArray(legend) ? legend[1] : legend;
}

export function createSwapSection({ keyboard, rig, element, whole, requestFrame }: SwapOptions): SwapSection {
  const scroll = createEnterScroll(element, requestFrame);
  const words = element.querySelector<HTMLElement>('.swap-words');
  const button = element.querySelector<HTMLButtonElement>('.swap-button');
  const status = element.querySelector<HTMLElement>('.swap-status');
  const light = rig.claim();

  const pulled = new Map<number, Pulled>();
  const raised = new Map<number, Raised>();
  /** The keys that are out, oldest first. */
  const order: number[] = [];
  let outCount = 0;
  let lastOut = KEYS.findIndex((key) => key.code === 'KeyG');

  const subject: Subject = { halfWidth: CASE_HALF.width, halfDepth: CASE_HALF.depth, height: BOARD_HEIGHT, centre: [0, 0] };
  const stop: CameraStop = { pose: swapPose(1), subject, share: 0 };
  const pose: Pose = { ...swapPose(1), target: [0, 0, 0] };

  let progress = 0;
  let live = false;
  /** A switch asked for before the board was whole, or -1. */
  let waiting = -1;
  let lastWords = -1;
  let lastControls = -1;
  let moving = false;
  let away = 0;
  let shownLive = false;

  const say = (): void => {
    if (button) {
      button.textContent = outCount > 0 ? (outCount > 1 ? 'Put the switches back' : 'Put the switch back') : 'Pull a switch out';
      button.setAttribute('aria-pressed', String(outCount > 0));
    }
  };
  const announce = (index: number, out: boolean): void => {
    if (!status) return;
    const name = keyName(index);
    status.textContent = out
      ? `The ${name} switch is out: its body, the stem on top and two metal legs underneath. Its square in the plate is empty.`
      : `The ${name} switch is back in its socket.`;
  };

  const toggle = (index: number): void => {
    if (!live) return;
    // Asked for while the board above is still closing: remembered, and done the moment it is whole.
    if (!whole()) {
      waiting = index;
      return;
    }
    let entry = pulled.get(index);
    if (!entry) {
      entry = { out: false, since: 0, cap: { position: 0, velocity: 0 }, body: { position: 0, velocity: 0 } };
      pulled.set(index, entry);
    }
    entry.out = !entry.out;
    entry.since = 0;
    outCount += entry.out ? 1 : -1;
    const at = order.indexOf(index);
    if (at >= 0) order.splice(at, 1);
    if (entry.out) {
      lastOut = index;
      order.push(index);
      // One more than there is room for: the one that has been out longest goes back.
      if (order.length > SWAP.most) {
        const oldest = pulled.get(order.shift()!);
        if (oldest?.out) {
          oldest.out = false;
          oldest.since = 0;
          outCount -= 1;
        }
      }
    }
    announce(index, entry.out);
    say();
    requestFrame();
  };
  const putAllBack = (): void => {
    for (const entry of pulled.values()) {
      if (!entry.out) continue;
      entry.out = false;
      entry.since = 0;
    }
    if (outCount > 0 && status) status.textContent = 'Every switch is back in its socket.';
    outCount = 0;
    order.length = 0;
    say();
    requestFrame();
  };
  const onButton = (): void => {
    if (outCount > 0) putAllBack();
    else toggle(lastOut);
  };
  button?.addEventListener('click', onButton);
  say();

  // The credit lies over the bottom of this screen; the screen keeps that much clear (swap.css).
  // Measured when the layout changes, never in a frame.
  const credit = document.querySelector<HTMLElement>('.credit');
  const creditWatch = credit
    ? new ResizeObserver(() => document.documentElement.style.setProperty('--credit-space', `${credit.offsetHeight}px`))
    : null;
  if (credit) creditWatch?.observe(credit);

  return {
    name: 'swap',
    stops: [stop],
    raised,
    get live() {
      return live;
    },
    toggle,
    take() {
      // Only an ordinary one-wide key: a long key's cap would hide the switch and its parts' names.
      const single = (key: number) => KEYS[key].w <= 1;
      const index = [...order].reverse().find(single) ?? (single(lastOut) ? lastOut : KEYS.findIndex((key) => key.code === 'KeyG'));
      const entry = pulled.get(index);
      const taken = { index, cap: entry?.cap.position ?? 0, body: entry?.body.position ?? 0, out: entry?.out ?? false };
      pulled.delete(index);
      raised.delete(index);
      if (taken.out) outCount -= 1;
      const at = order.indexOf(index);
      if (at >= 0) order.splice(at, 1);
      putAllBack();
      return taken;
    },
    give(index, out, cap, body) {
      if (!out && cap <= 0 && body <= 0) {
        // Already seated: only the words need to catch up.
        announce(index, false);
        say();
        return;
      }
      pulled.set(index, { out, since: SWAP.lag, cap: { position: cap, velocity: 0 }, body: { position: body, velocity: 0 } });
      if (out) {
        outCount += 1;
        order.push(index);
        lastOut = index;
      }
      announce(index, out);
      say();
      requestFrame();
    },
    setAway(amount) {
      away = amount;
    },
    step(_clock: Clock, free: boolean, aspect: number) {
      progress = free ? scroll.progress() : 0;
      const wasLive = live;
      // Live as soon as the section is reached, so its button and its line are there at once. The
      // board above follows the scroll on a spring and can still be closing for a moment after a
      // quick scroll; they used to wait for it, and seemed late. A switch asked for meanwhile waits.
      live = progress >= SWAP.liveFrom && away <= 0;
      // Leaving the section puts every switch back: the board above must be whole to come apart.
      if (wasLive && !live) {
        waiting = -1;
      }
      // Above this screen nothing may stay out, however it came to be out: a key handed back by the
      // close-up after the page had already scrolled up past here used to be left floating, because
      // this was only checked at the moment of leaving. (Going on down the page, the close-up has
      // taken its key and sent the rest home.)
      if (!live && away <= 0) {
        let anyOut = false;
        for (const entry of pulled.values()) anyOut ||= entry.out;
        if (anyOut) putAllBack();
      }
      if (live && waiting >= 0 && whole()) {
        const index = waiting;
        waiting = -1;
        toggle(index);
      }
      // The hint, the button and the status line are shown a little more widely than keys can be
      // pulled: scrolling back up from the close-up they return with the rest of the words, which
      // follow the scroll, and are all there by the time a key can be pulled again.
      // Shown from the start of their own fade-in (SWAP.controls), which ends just as keys can be pulled.
      const visible = progress >= SWAP.liveFrom - SWAP.controls && away < 1;
      if (visible !== shownLive) {
        shownLive = visible;
        if (button) button.disabled = !visible;
        // Until then its words do not take clicks meant for the keys under them (swap.css).
        element.toggleAttribute('data-live', visible);
      }

      const base = swapPose(aspect);
      pose.yaw = base.yaw;
      pose.pitch = base.pitch;
      pose.distance = base.distance;
      pose.fill = base.fill;
      pose.shiftDown = base.shiftDown;
      pose.shiftRight = base.shiftRight ?? 0;
      pose.target[1] = base.target[1];
      stop.pose = pose;
      stop.share = easeInOutSine(clamp01(progress / SWAP.cameraBy));
      moving = false;
    },
    update(clock: Clock, _view: SolvedView) {
      const calm = prefersReducedMotion();
      let top = 0;
      let changed = false;
      // How much of its height a pulled part may keep at this point of the scroll (see SWAP.homeBy).
      const room = whole() ? clamp01((progress - SWAP.homeBy) / (SWAP.liveFrom - SWAP.homeBy)) : 0;
      for (const [index, entry] of pulled) {
        entry.since += clock.delta;
        const late = calm || entry.since >= SWAP.lag;
        const spring = calm ? SWAP.calm : entry.out ? SWAP.out : SWAP.home;
        // Coming out the cap leads; going home the switch does. Until its turn comes, the other
        // part carries on with what it was doing, so a press half-way through never freezes it.
        const capTarget = entry.out || !late ? SWAP.capPull : 0;
        const bodyTarget = entry.out && late ? SWAP.switchPull : 0;
        const capBefore = entry.cap.position;
        const bodyBefore = entry.body.position;
        // (A cap still seated when its key is pressed twice quickly has nothing to carry on with.)
        if (entry.out || late || capBefore > 0) stepSpring(entry.cap, capTarget, spring, clock.delta);
        stepSpring(entry.body, bodyTarget, spring, clock.delta);
        if (room < 1) {
          const capMost = SWAP.capPull * room;
          const bodyMost = SWAP.switchPull * room;
          if (entry.cap.position > capMost) {
            entry.cap.position = capMost;
            entry.cap.velocity = Math.min(entry.cap.velocity, 0);
          }
          if (entry.body.position > bodyMost) {
            entry.body.position = bodyMost;
            entry.body.velocity = Math.min(entry.body.velocity, 0);
          }
        }
        // A part cannot go below its seat.
        for (const part of [entry.cap, entry.body]) {
          if (part.position < 0) {
            part.position = 0;
            part.velocity = 0;
          }
        }
        // The cap never comes down past the top of its switch.
        if (entry.cap.position < entry.body.position) entry.cap.position = entry.body.position;

        const capRest = Math.abs(entry.cap.position - (entry.out ? SWAP.capPull : 0)) < REST.position && Math.abs(entry.cap.velocity) < REST.velocity;
        const bodyRest = Math.abs(entry.body.position - (entry.out ? SWAP.switchPull : 0)) < REST.position && Math.abs(entry.body.velocity) < REST.velocity;
        if (capRest && bodyRest) {
          entry.cap.position = entry.out ? SWAP.capPull : 0;
          entry.body.position = entry.out ? SWAP.switchPull : 0;
          entry.cap.velocity = entry.body.velocity = 0;
        } else {
          moving = true;
        }
        if (entry.cap.position !== capBefore || entry.body.position !== bodyBefore) changed = true;
        keyboard.keycaps.move(index, CapMove.Pull, entry.cap.position);
        keyboard.switches.setPull(index, entry.body.position);
        top = Math.max(top, entry.cap.position);
        if (entry.cap.position > 0) {
          const lift = raised.get(index);
          if (lift) {
            lift.cap = entry.cap.position;
            lift.body = entry.body.position;
          } else raised.set(index, { cap: entry.cap.position, body: entry.body.position });
        } else raised.delete(index);
        if (!entry.out && capRest && bodyRest) pulled.delete(index);
      }
      if (changed) rig.touch();
      light.share = top > 0 ? 1 : 0;
      light.top = top;
      light.strength = KEY_SHADOW.intensity;

      if (words) {
        const shown = Math.round(clamp01((progress - SWAP.words[0]) / (SWAP.words[1] - SWAP.words[0])) * (1 - away) * 100) / 100;
        if (shown !== lastWords) {
          words.style.opacity = String(shown);
          // Unseen, they must not take clicks meant for the keys under them.
          words.style.visibility = shown > 0 ? '' : 'hidden';
          lastWords = shown;
        }
        // The hint, the button and the status line fade in with the scroll over the last stretch
        // before keys can be pulled, and are wholly there by then; scrolling back down into the
        // close-up they fade with the scroll as well.
        const controls = Math.round(clamp01((progress - SWAP.liveFrom) / SWAP.controls + 1) * (1 - away) * 100) / 100;
        if (controls !== lastControls) {
          words.style.setProperty('--controls', String(controls));
          lastControls = controls;
        }
      }
      return moving;
    },
    dispose() {
      scroll.dispose();
      creditWatch?.disconnect();
      document.documentElement.style.removeProperty('--credit-space');
      button?.removeEventListener('click', onButton);
      light.share = 0;
      if (words) words.style.opacity = words.style.visibility = '';
    },
  };
}
