import type { Clock } from '../app/clock';
import { prefersReducedMotion } from '../app/reduced-motion';
import { SWITCH } from '../keyboard/dimensions';
import type { Keyboard } from '../keyboard/keyboard';
import { CapMove } from '../keyboard/keycaps';
import { KEYS } from '../keyboard/layout';
import { BOARD_HEIGHT, CASE_HALF, boardToWorld } from '../keyboard/shape';
import type { SwitchLookName } from '../keyboard/switch-looks';
import { ACTUATION, CONTACT, SWITCH_HEIGHTS } from '../keyboard/switch-parts';
import { easeInOutSine } from '../motion/easing';
import { stepSpring, type SpringConfig, type SpringState } from '../motion/spring';
import type { CameraStop, Section } from '../scene/sections';
import { LENS, isPortrait, poseFor, type Pose, type SolvedView, type Subject } from '../scene/view';
import type { SwapSection } from '../swap/section';
import { createHeroSwitch } from './hero-switch';

/**
 * "Inside one key": the page scrolls on from the last board screen, and one switch is followed
 * all the way in and back.
 *
 * In page order (`p` runs 0 to 1 over the whole stretch, the numbers are in INSIDE below):
 *  - the key that was last pulled (or a middle key, if none was) rises off the board with its
 *    cap, and the camera goes up with it until the board has dropped out of the picture;
 *  - the switch comes apart along its own axis into its six parts, each named beside it;
 *  - it closes again, the cap goes back on, and the two housings turn to glass;
 *  - it is pressed, slowly: the stem goes down, the spring is squeezed, the legs let go of the
 *    leaf, and the leaf meets the fixed contact with a flash. Each time they meet, the key's
 *    letter is typed on the page. Holding a key presses it too;
 *  - the housings turn solid, and the key goes back down into its place while the camera returns
 *    to where the page began, where the colour choices are waiting.
 *
 * Everything follows the scroll position, smoothed a little; scrolling back runs it backward.
 */
export const INSIDE = {
  /** Millimetres the switch rises above its pulled-out height: enough for the board to leave the picture. */
  rise: 270,
  /** Millimetres a pulled switch and its cap stand out of the board (swap/section.ts has the same two). */
  pulled: { body: 24, capAbove: 20 },
  /** How much further above the switch the cap stands when the switch is apart. */
  capApart: 2.5,
  // The stretches of `p`.
  pullOut: [0, 0.06],
  rising: [0, 0.17],
  cameraIn: [0, 0.15],
  // It starts to come apart while still rising, soon after it has left the board.
  apartOut: [0.06, 0.21],
  apartIn: [0.29, 0.38],
  capOn: [0.33, 0.41],
  // Only once the switch is whole again: a part turning to glass on its own shows its own inside faces through itself.
  glassOn: [0.38, 0.48],
  glassOff: [0.755, 0.83],
  turn: [0.29, 0.43],
  pressDown: [0.46, 0.62],
  pressUp: [0.68, 0.76],
  // The way back: the camera swings out to where it stood for the parts, rides down with the switch,
  // and draws back to the whole board as it lands. The two turns overlap, so the turning never stops and starts.
  turnBack: [0.76, 0.96],
  goingHome: [0.81, 0.955],
  homeView: [0.86, 1],
  /** The words for the two halves, and the parts' names, each shown between these. */
  wordsParts: [0.1, 0.31],
  wordsPress: [0.39, 0.79],
  /** The camera, apart and pressed: degrees round and above, millimetres away, and the height above the switch's seat it looks at. */
  apartView: { yaw: 30, yawDrift: 18, pitch: 13, distance: 262, tall: 400, aim: 5.5 },
  pressView: { yaw: 93, pitch: 3, distance: 84, tall: 150, aim: 1 },
  /** Where the picture sits on a wide screen (to the right of the words) and a tall one (above them). */
  wide: { shiftRight: 0.1, shiftDown: 0 },
  narrow: { shiftRight: 0.12, shiftDown: -0.07 },
  /** What is drawn chases the scroll at this rate per second. */
  follow: 9,
  /** A key held by the visitor: the stem's own spring. */
  finger: { stiffness: 560, damping: 34 } satisfies SpringConfig,
  /** Seconds the flash at the contacts takes to die away. */
  flash: 0.28,
  /** How dark the switch is drawn when seated (as keyboard/switches.ts), and the millimetres of lift by which it is fully itself. */
  seatedDark: 0.86,
  darkBelow: 9,
  /** Where the journey begins: this share of a screen before the stretch reaches the top of the window. */
  startsAt: 0.55,
  /** How many typed letters stay on the page. */
  letters: 14,
} as const;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
const ramp = (p: number, [from, to]: readonly [number, number] | readonly number[]) => clamp01((p - from) / (to - from));
const ease = (p: number, window: readonly number[]) => easeInOutSine(ramp(p, window));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 outside the window, 1 inside, with soft edges. */
const within = (p: number, [from, to]: readonly number[], edge = 0.03) => Math.min(ramp(p, [from, from + edge]), 1 - ramp(p, [to - edge, to]));

export interface InsideSection extends Section {
  /** The close-up has the page: keys press its switch, and pull nothing. */
  readonly engaged: boolean;
  /** A key on the real keyboard went down or came up. */
  hold(index: number, down: boolean): void;
}

export interface InsideOptions {
  keyboard: Keyboard;
  swap: SwapSection;
  switchLook: SwitchLookName;
  /** The tall stretch of page (`.inside`). */
  element: HTMLElement;
  /** Canvas size in CSS pixels; read each frame. */
  size: { width: number; height: number };
  requestFrame: () => void;
}

/** What a key types. */
function letterOf(index: number): string {
  const { legend, code } = KEYS[index];
  if (code === 'Space') return '␣';
  const text = Array.isArray(legend) ? legend[1] : legend;
  return text.length === 1 ? text.toLowerCase() : text;
}

export function createInsideSection({ keyboard, swap, switchLook, element, size, requestFrame }: InsideOptions): InsideSection {
  const hero = createHeroSwitch(switchLook);
  keyboard.switches.group.add(hero.group);
  // A cap lifted far above the board must not vanish with the board when it leaves the picture.
  keyboard.keycaps.group.traverse((object) => {
    object.frustumCulled = false;
  });

  const steps = Array.from(element.querySelectorAll<HTMLElement>('.inside-step'));
  const names = Array.from(element.querySelectorAll<HTMLElement>('.inside-parts li'));
  const typed = element.querySelector<HTMLElement>('.inside-typed');
  const status = element.querySelector<HTMLElement>('.inside-status');

  // Where the stretch starts and how long it is: from the moment its top comes into view to the
  // moment the screen after it has arrived. Measured when the layout changes, never in a frame.
  let start = 0;
  let pinAt = 0;
  let length = 1;
  const measure = (): void => {
    const top = element.getBoundingClientRect().top + window.scrollY;
    pinAt = top;
    // The journey does not begin as this stretch comes into view, but most of a screen later:
    // until then the board stays whole and still, with time to pull a switch.
    start = top - window.innerHeight * INSIDE.startsAt;
    const end = Math.min(top + element.offsetHeight, document.documentElement.scrollHeight - window.innerHeight);
    length = Math.max(end - start, 1);
    requestFrame();
  };
  const observer = new ResizeObserver(measure);
  observer.observe(element);
  observer.observe(document.documentElement);
  window.addEventListener('scroll', requestFrame, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  measure();

  const subject: Subject = { halfWidth: CASE_HALF.width, halfDepth: CASE_HALF.depth, height: BOARD_HEIGHT };
  const pose: Pose = { yaw: 0, pitch: 0, target: [0, 0, 0], distance: 400, fill: [1, 1], shiftDown: 0, shiftRight: 0 };
  const close: CameraStop = { pose, subject, share: 0 };
  const home: CameraStop = { pose: poseFor('hero', 1, subject), subject, share: 0 };

  let p = 0;
  let engaged = false;
  let index = -1;
  /** The key's cap and switch as they stood when it was taken from the screen above. */
  let from = { cap: 0, body: 0, out: false };
  let wasOut = false;
  let aspect = 1;
  let moving = false;
  const held = new Set<number>();
  const finger: SpringState = { position: 0, velocity: 0 };
  let flash = 0;
  let closed = false;
  let letters = '';
  const shown = { steps: steps.map(() => -1), names: names.map(() => -1), places: names.map(() => '') };
  const world = [0, 0, 0];

  const engage = (): void => {
    const taken = swap.take();
    index = taken.index;
    from = taken;
    wasOut = taken.out;
    engaged = true;
    keyboard.switches.setHidden(index, true);
    const key = KEYS[index];
    hero.group.visible = true;
    hero.place(key.cx, 0, key.cz);
    letters = '';
    if (typed) typed.textContent = '';
  };
  const release = (atStart: boolean): void => {
    engaged = false;
    held.clear();
    finger.position = finger.velocity = 0;
    hero.group.visible = false;
    hero.setDepth(0);
    hero.setSpark(0);
    keyboard.switches.setHidden(index, false);
    keyboard.keycaps.move(index, CapMove.Travel, 0);
    if (atStart) {
      // Back up to the board screen: the key is handed back as it was found.
      keyboard.keycaps.move(index, CapMove.Pull, from.cap);
      keyboard.switches.setPull(index, from.body);
      // ...but on its way home: back on the board screen it settles into its place by itself, and
      // is not left standing out of the board.
      if (wasOut || from.cap > 0 || from.body > 0) swap.give(index, false, from.cap, from.body);
    } else {
      keyboard.keycaps.move(index, CapMove.Pull, 0);
      keyboard.switches.setPull(index, 0);
    }
  };

  const setOpacity = (list: HTMLElement[], last: number[], i: number, value: number): void => {
    const rounded = Math.round(value * 100) / 100;
    if (rounded === last[i]) return;
    list[i].style.opacity = String(rounded);
    list[i].style.visibility = rounded > 0 ? 'visible' : 'hidden';
    last[i] = rounded;
  };

  let screenY = 0;
  /** Screen position, in CSS pixels, of a point in the plate's frame. Returns x; y goes to `screenY`. */
  const project = (view: SolvedView, x: number, y: number, z: number): number => {
    boardToWorld(x, y, z, world, 0);
    const m = view.viewProjection;
    const w = m[3] * world[0] + m[7] * world[1] + m[11] * world[2] + m[15];
    screenY = (0.5 - (0.5 * (m[1] * world[0] + m[5] * world[1] + m[9] * world[2] + m[13])) / w) * size.height;
    return (0.5 + (0.5 * (m[0] * world[0] + m[4] * world[1] + m[8] * world[2] + m[12])) / w) * size.width;
  };

  return {
    name: 'inside',
    stops: [close, home],
    get engaged() {
      return engaged;
    },
    hold(key, down) {
      if (down) held.add(key);
      else held.delete(key);
      requestFrame();
    },
    step(clock: Clock, free: boolean, screen: number) {
      aspect = screen;
      const wanted = free ? clamp01((window.scrollY - start) / length) : 0;
      if (prefersReducedMotion() || clock.delta <= 0) p = wanted;
      else p += (wanted - p) * (1 - Math.exp(-clock.delta * INSIDE.follow));
      if (Math.abs(wanted - p) < 0.0004) p = wanted;
      moving = p !== wanted;
      swap.setAway(ramp(p, [0, 0.05]));

      const inside = p > 0 && p < 1;
      if (inside && !engaged) engage();
      else if (!inside && engaged) release(p <= 0);

      // Once the key is well clear of the board it no longer matters how it stood when it was taken:
      // scrolling back, it comes down with the scroll all the way into its seat, with no hand-over
      // part-way and nothing left for a spring to finish.
      if (engaged && p >= INSIDE.pullOut[1]) from.cap = from.body = 0;
      const tall = isPortrait(aspect);
      const apartView = INSIDE.apartView;
      const pressView = INSIDE.pressView;
      const k = ease(p, INSIDE.turn) * (1 - ease(p, INSIDE.turnBack));
      const frame = tall ? INSIDE.narrow : INSIDE.wide;
      pose.yaw = mix(apartView.yaw + apartView.yawDrift * ramp(p, [0.06, 0.31]), pressView.yaw, k);
      pose.pitch = mix(apartView.pitch, pressView.pitch, k);
      pose.distance = mix(tall ? apartView.tall : apartView.distance, tall ? pressView.tall : pressView.distance, k);
      pose.shiftRight = frame.shiftRight;
      pose.shiftDown = frame.shiftDown;
      if (index >= 0) {
        const key = KEYS[index];
        boardToWorld(key.cx, bodyAt(p) + mix(apartView.aim, pressView.aim, k), key.cz, pose.target, 0);
      }
      close.share = ease(p, INSIDE.cameraIn);
      home.pose = poseFor('hero', aspect, subject);
      home.share = ease(p, INSIDE.homeView);
    },
    update(clock: Clock, view: SolvedView) {
      if (!engaged) {
        // (Also the first frames: the close-up was in the scene only to have its shaders built.)
        hero.group.visible = false;
        for (let i = 0; i < steps.length; i += 1) setOpacity(steps, shown.steps, i, 0);
        for (let i = 0; i < names.length; i += 1) setOpacity(names, shown.names, i, 0);
        return moving;
      }
      const calm = prefersReducedMotion();
      const key = KEYS[index];
      const body = bodyAt(p);
      const apart = ease(p, INSIDE.apartOut) * (1 - ease(p, INSIDE.apartIn));
      const seat = ease(p, INSIDE.capOn);
      const glass = ease(p, INSIDE.glassOn) * (1 - ease(p, INSIDE.glassOff));

      // The press: the page's own slow one, and the visitor's finger on any key.
      const shownPress = SWITCH.totalTravel * ease(p, INSIDE.pressDown) * (1 - ease(p, INSIDE.pressUp));
      const fingerOn = held.size > 0 && seat >= 1 && glass > 0.5;
      const target = fingerOn ? SWITCH.totalTravel : 0;
      if (calm) {
        finger.position = target;
        finger.velocity = 0;
      } else if (finger.position !== target || finger.velocity !== 0) {
        stepSpring(finger, target, INSIDE.finger, clock.delta);
        if (finger.position > SWITCH.totalTravel || finger.position < 0) {
          finger.position = clamp01(finger.position / SWITCH.totalTravel) * SWITCH.totalTravel;
          finger.velocity = 0;
        }
        if (Math.abs(finger.position - target) < 0.004 && Math.abs(finger.velocity) < 0.05) {
          finger.position = target;
          finger.velocity = 0;
        } else moving = true;
      }
      const depth = Math.max(shownPress, finger.position);

      const touching = depth >= ACTUATION;
      if (touching && !closed) {
        flash = 1;
        letters = (letters + letterOf(index)).slice(-INSIDE.letters);
        if (typed) typed.textContent = letters;
        if (status) status.textContent = 'The contacts touch: the letter is sent.';
      } else if (!touching && closed && status) status.textContent = 'The contacts are apart.';
      closed = touching;
      if (flash > 0) {
        flash = calm ? 0 : flash * Math.exp(-clock.delta / INSIDE.flash);
        if (flash < 0.01) flash = 0;
        else moving = true;
      }

      const capAbove =
        (mix(from.cap - from.body, INSIDE.pulled.capAbove, ease(p, INSIDE.pullOut)) + INSIDE.capApart * apart) * (1 - seat);
      keyboard.keycaps.move(index, CapMove.Pull, body + capAbove);
      keyboard.keycaps.move(index, CapMove.Travel, depth * seat);
      hero.place(key.cx, body, key.cz);
      // Down among the keys it darkens, as the board's own switches are under their caps, so that
      // handing over to the board's switch at the bottom changes nothing that can be seen.
      hero.setShade(1 - INSIDE.seatedDark * (1 - clamp01(body / INSIDE.darkBelow)));
      hero.setApart(apart);
      hero.setGlass(glass);
      hero.setDepth(depth);
      // A flash as they meet, and a small steady light for as long as they stay touching.
      hero.setSpark(Math.max(flash, touching ? 0.4 : 0));

      // The words.
      const windows = [INSIDE.wordsParts, INSIDE.wordsPress];
      for (let i = 0; i < steps.length; i += 1) setOpacity(steps, shown.steps, i, within(p, windows[i] ?? [2, 3]));

      // Each part's name, level with the part, all ending on one line to its left.
      const named = clamp01((apart - 0.6) / 0.4);
      const perMm = size.height / (2 * Math.tan((LENS.fov * Math.PI) / 360) * view.distance);
      const capMiddle = body + capAbove + SWITCH_HEIGHTS.top + 4;
      const heights = [capMiddle, ...hero.middles.map((y) => body + y)];
      const reach = [9.5, 7.2, 4, 2.8, 4, 8];
      // The names lie in the block that sticks to the screen; until it has stuck it is still on its way up.
      const pinTop = Math.max(0, pinAt - window.scrollY);
      const column = project(view, key.cx, body, key.cz) - 13 * perMm - 18;
      for (let i = 0; i < names.length; i += 1) {
        setOpacity(names, shown.names, i, named);
        if (named === 0) continue;
        const back = i === 4 ? hero.contactsBack - CONTACT.leafZ : 0;
        const x = project(view, key.cx, heights[i] ?? body, key.cz - back);
        const lead = Math.max(Math.round(x - reach[i] * perMm - column - 6), 8);
        const place = `${Math.round(column)},${Math.round(screenY - pinTop)},${lead}`;
        if (place === shown.places[i]) continue;
        names[i].style.transform = `translate3d(${Math.round(column)}px, ${Math.round(screenY - pinTop) - 7}px, 0) translateX(-100%)`;
        names[i].style.setProperty('--lead', `${lead}px`);
        shown.places[i] = place;
      }
      return moving;
    },
    dispose() {
      observer.disconnect();
      window.removeEventListener('scroll', requestFrame);
      window.removeEventListener('resize', measure);
      if (engaged) release(false);
      hero.group.removeFromParent();
    },
  };

  /** Millimetres the switch stands above its seat at `at`: pulled out, risen, and at the end set back down. */
  function bodyAt(at: number): number {
    const pulled = mix(from.body, INSIDE.pulled.body, ease(at, INSIDE.pullOut));
    return (pulled + INSIDE.rise * ease(at, INSIDE.rising)) * (1 - ease(at, INSIDE.goingHome));
  }
}
