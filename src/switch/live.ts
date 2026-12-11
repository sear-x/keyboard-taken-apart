import { prefersReducedMotion } from '../app/reduced-motion';
import { stepSpring, type SpringConfig, type SpringState } from '../motion/spring';
import { bladeSvg, slide, springPaths } from './figure';
import { TRAVEL, touching } from './model';

/**
 * What makes the close-up move.
 *
 * Holding any key, or pressing on the picture, pushes the stem down; letting go lets the spring
 * lift it. Left alone, it presses itself slowly so the working can be watched. It runs only while
 * it is on screen, and stops when nothing is moving. With "reduce motion" there is no travelling:
 * the picture is either up or down.
 */
const MOTION = {
  /** A finger pushing down: quick, and it stops dead on the floor of the switch. */
  down: { stiffness: 620, damping: 36 } satisfies SpringConfig,
  /** The spring lifting the stem: a little livelier. */
  up: { stiffness: 520, damping: 30 } satisfies SpringConfig,
  /** Seconds for the lamp to come on, and to go out. */
  lampOn: 0.05,
  lampOff: 0.16,
  /** Seconds the flash at the contacts takes to die away. */
  spark: 0.22,
  /** Left alone this long, it presses itself. */
  idleAfter: 3,
  /** One self-press: seconds held down, and the whole round. */
  tour: { held: 1.1, every: 3 },
} as const;

/** Keys that move the page or the focus are left to do that. */
const NOT_A_PRESS = new Set(['Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);

const inField = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('input, select, textarea, [contenteditable]') !== null;

export function runSwitch(host: HTMLElement, svg: SVGSVGElement, status: HTMLElement | null): () => void {
  const part = <T extends SVGElement>(name: string): T | null => svg.querySelector<T>(`[data-part="${name}"]`);
  const sliders = ['pole', 'body', 'top'].map((name) => part<SVGGElement>(name));
  const springBack = part<SVGPathElement>('spring-back');
  const springFront = part<SVGPathElement>('spring-front');
  const blade = part<SVGGElement>('blade');

  const stem: SpringState = { position: 0, velocity: 0 };
  const held = new Set<string>();
  let pointerDown = false;
  let visible = false;
  let frame = 0;
  let last = 0;
  let idle: number = MOTION.idleAfter;
  let tourClock = 0;
  let lamp = 0;
  let spark = 0;
  let wasTouching = false;
  let drawn = -1;

  const draw = (): void => {
    const depth = stem.position;
    if (depth !== drawn) {
      const move = slide(depth);
      for (const group of sliders) group?.setAttribute('transform', move);
      const coil = springPaths(depth);
      springBack?.setAttribute('d', coil.back);
      springFront?.setAttribute('d', coil.front);
      if (blade) blade.innerHTML = bladeSvg(depth);
      drawn = depth;
    }
    svg.style.setProperty('--on', lamp.toFixed(3));
    svg.style.setProperty('--spark', spark.toFixed(3));
  };

  const tick = (now: number): void => {
    frame = 0;
    const delta = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
    last = now;
    const calm = prefersReducedMotion();
    const pressed = pointerDown || held.size > 0;

    idle = pressed ? 0 : idle + delta;
    const touring = !calm && !pressed && idle >= MOTION.idleAfter;
    if (touring) tourClock += delta;
    else tourClock = 0;
    const want = pressed || (touring && tourClock % MOTION.tour.every < MOTION.tour.held) ? TRAVEL : 0;

    if (calm) {
      stem.position = want;
      stem.velocity = 0;
    } else {
      stepSpring(stem, want, want > 0 ? MOTION.down : MOTION.up, delta);
      // The stem stops on the floor of the switch, and under its roof.
      if (stem.position > TRAVEL || stem.position < 0) {
        stem.position = Math.min(Math.max(stem.position, 0), TRAVEL);
        stem.velocity = 0;
      }
      if (Math.abs(stem.position - want) < 0.003 && Math.abs(stem.velocity) < 0.05) {
        stem.position = want;
        stem.velocity = 0;
      }
    }

    const closed = touching(stem.position);
    if (closed && !wasTouching) spark = 1;
    if (closed !== wasTouching && status) status.textContent = closed ? 'The contacts are touching: the key is sent.' : 'The contacts are apart.';
    wasTouching = closed;
    const level = closed ? 1 : 0;
    lamp = calm ? level : lamp + (level - lamp) * (1 - Math.exp(-delta / (closed ? MOTION.lampOn : MOTION.lampOff)));
    if (Math.abs(level - lamp) < 0.004) lamp = level;
    spark = calm ? 0 : spark * Math.exp(-delta / MOTION.spark);
    if (spark < 0.004) spark = 0;

    draw();
    const settled = stem.position === want && stem.velocity === 0 && lamp === level && spark === 0;
    // Left alone with motion allowed, it keeps going: the wait for the next self-press is part of the round.
    if (visible && (!settled || (!calm && !pressed))) frame = requestAnimationFrame(tick);
  };
  const run = (): void => {
    if (frame || !visible) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  };

  const press = (event: PointerEvent): void => {
    pointerDown = true;
    host.setPointerCapture(event.pointerId);
    run();
  };
  const release = (): void => {
    pointerDown = false;
    run();
  };
  const keyDown = (event: KeyboardEvent): void => {
    if (!visible || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (NOT_A_PRESS.has(event.key) || /^F\d+$/.test(event.key) || inField(event.target)) return;
    held.add(event.code);
    run();
  };
  const keyUp = (event: KeyboardEvent): void => {
    // A key held with Cmd on a Mac never reports its own release.
    if (event.key === 'Meta') held.clear();
    else held.delete(event.code);
    run();
  };
  const letGo = (): void => {
    held.clear();
    pointerDown = false;
    run();
  };

  const watch = new IntersectionObserver(
    (entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) run();
      else letGo();
    },
    { threshold: 0.2 },
  );
  watch.observe(host);

  const passive = { passive: true } as const;
  host.addEventListener('pointerdown', press);
  host.addEventListener('pointerup', release, passive);
  host.addEventListener('pointercancel', release, passive);
  window.addEventListener('keydown', keyDown, passive);
  window.addEventListener('keyup', keyUp, passive);
  window.addEventListener('blur', letGo, passive);
  draw();

  return () => {
    watch.disconnect();
    if (frame) cancelAnimationFrame(frame);
    host.removeEventListener('pointerdown', press);
    host.removeEventListener('pointerup', release);
    host.removeEventListener('pointercancel', release);
    window.removeEventListener('keydown', keyDown);
    window.removeEventListener('keyup', keyUp);
    window.removeEventListener('blur', letGo);
  };
}
