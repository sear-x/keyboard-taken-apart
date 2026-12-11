import type { Camera, Scene, WebGLRenderer } from 'three';
import type { Clock } from '../app/clock';
import { prefersReducedMotion } from '../app/reduced-motion';
import type { Keyboard } from '../keyboard/keyboard';
import { BOARD_HEIGHT, CASE_HALF } from '../keyboard/shape';
import type { LightRig } from '../lighting/light-rig';
import { KEY_SHADOW } from '../lighting/studio';
import type { CameraStop, Section } from '../scene/sections';
import { apartLiftScale, apartPose, approachPose, isPortrait, type SolvedView, type Subject } from '../scene/view';
import { createHoldScroll } from '../scroll/progress';
import { createFollow, TOGETHER } from './follow';
import { createInnerBuild } from './inner-build';
import { createLabels } from './labels';
import { createLayers, type Layers } from './layers';
import {
  APART,
  approachShareAt,
  headingOpacityAt,
  lineOpacitiesAt,
  LINE_COUNT,
  MAX_LIFT,
  openAt,
  stackShareAt,
} from './timeline';

export interface ApartSection extends Section {
  /** Opacity of the whole picture, 0..1. Below 1 only during the "reduce motion" fade. */
  readonly fade: number;
  /** How firmly the keycaps sit on their switches, 1 (on) to 0 (lifted clear): a lifted cap has nothing under it to press. */
  readonly seated: number;
  /** Every layer is back in the case. */
  readonly together: boolean;
}

export interface ApartOptions {
  keyboard: Keyboard;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: Camera;
  rig: LightRig;
  /** Canvas size in CSS pixels; read each frame. */
  size: { width: number; height: number };
  /** The section's element on the page (`.apart`). */
  element: HTMLElement;
  requestFrame: () => void;
}

/** Shadows between the layers ease off to this as the gaps open: with a light overhead every layer lies wholly in the shadow of the one above, and at full strength the lower layers would go dull. */
const APART_SHADOW = 0.5;
/** The text lines have gone by the time the board has closed up this far (0..1) on the way to the next section. */
const LINES_GONE_BY = 0.25;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

/** How much further back the camera stands half-way through its swing on a tall screen (0.14: about a tenth at the most, since it counts by the share of the swing done). */
const SWING_BACK = 0.14;

/**
 * "Pull it apart": the page scrolls through this section while the board separates into its
 * layers, each with one line of text beside it; scrolling on past it, or back, puts the board
 * together again. Everything here follows the scroll position on a spring (follow.ts); the page
 * itself always scrolls natively.
 */
export function createApartSection(options: ApartOptions): ApartSection | null {
  const { keyboard, rig, size, element, requestFrame } = options;
  const pinned = element.querySelector<HTMLElement>('.apart-pin');
  const list = element.querySelector<HTMLElement>('.apart-list');
  if (!pinned || !list) return null;

  const scroll = createHoldScroll(element, pinned, requestFrame);
  const follow = createFollow();
  const labels = createLabels(list, element.querySelector<HTMLElement>('.apart-head'), requestFrame);
  const lineOpacities = new Array<number>(LINE_COUNT).fill(0);
  const light = rig.claim();

  // The circuit board and the foam cannot be seen until the board comes apart, so they are built
  // after the opening. Until they exist the board stays together.
  let layers: Layers | null = null;
  const inner = createInnerBuild(keyboard, options.renderer, options.scene, options.camera, () => {
    layers = createLayers(keyboard);
    requestFrame();
  });

  const subject: Subject = { halfWidth: CASE_HALF.width, halfDepth: CASE_HALF.depth, height: BOARD_HEIGHT };
  const stackSubject: Subject = { ...subject };
  // First the camera comes in on the board; then, as the stack opens, it turns and backs away
  // just far enough to hold the stack as tall as it stands this frame.
  const approach: CameraStop = { pose: approachPose(1), subject, share: 0 };
  const stack: CameraStop = { pose: apartPose(1, 0), subject: stackSubject, share: 0 };
  const stops = [approach, stack];

  let t = TOGETHER;
  let fade = 1;
  let moving = false;
  let aspect = 1;

  return {
    name: 'apart',
    stops,
    get fade() {
      return fade;
    },
    get seated() {
      if (!layers) return 1;
      return Math.max(1 - (layers.lifts[0] - layers.lifts[1]) / APART.seatedWithin, 0);
    },
    get together() {
      // From where the scroll has put the board this frame, not from the lifts last drawn: the
      // last screen asks before this frame's lifts are applied, and on the frame the board closed
      // it was told "not yet" and then nothing drew again to correct it (a fast scroll to the
      // bottom left the switches locked; owner's testing, D-138).
      return !layers || t <= APART.layers[0].start;
    },
    step(clock: Clock, free: boolean, screen: number) {
      aspect = screen;
      const wanted = scroll.progress();
      // A visitor already into the section (a reload part-way down, a quick scroll) is waiting
      // for the inner parts and gets them at once.
      if (free && !inner.asked) inner.ask(wanted > APART.layers[0].start);
      const state = follow.step(free && layers ? wanted : Math.min(wanted, APART.layers[0].start), free ? clock.delta : 0, prefersReducedMotion());
      t = free ? state.t : TOGETHER;
      fade = state.fade;
      moving = free && state.moving;

      const open = openAt(t);
      stackSubject.height = BOARD_HEIGHT + MAX_LIFT * apartLiftScale(aspect) * open;
      approach.pose = approachPose(aspect);
      approach.share = approachShareAt(t);
      stack.pose = apartPose(aspect, open);
      stack.share = stackShareAt(t);
      // On a tall screen the camera swings a long way round between its two views, and half-way
      // the board lies corner to corner across the screen: it stands a little further back in
      // the middle of the swing, so no corner reaches the edge.
      if (isPortrait(aspect)) stack.pose.back = 1 + SWING_BACK * Math.sin(Math.PI * stack.share);
    },
    update(_clock: Clock, view: SolvedView) {
      const calm = prefersReducedMotion();
      const scale = apartLiftScale(aspect);
      if (layers?.apply(t, scale)) rig.touch();

      const top = layers ? layers.lifts[0] : 0;
      const open = clamp01(top / (MAX_LIFT * scale));
      light.share = 1;
      light.top = top;
      light.strength = KEY_SHADOW.intensity + (APART_SHADOW - KEY_SHADOW.intensity) * open;

      if (layers) {
        // With "reduce motion" and stacked lines the picture is already fully apart, but there is
        // still room for only one line: the lines follow the page instead, so all eight can be read.
        const stacked = labels.stacked;
        const closing = scroll.closing();
        const lineT = calm && stacked ? (t >= 1 ? Math.max(scroll.progress(), APART.lineAfter) : TOGETHER) : t;
        lineOpacitiesAt(lineT, lineOpacities, stacked);
        // The heading goes as the board starts to close for the next section. In the column each
        // line leaves as it came: with its own layer, as that layer drops back into the stack.
        const staying = stacked ? (closing > 0.02 ? 0 : 1) : 1 - clamp01(closing / LINES_GONE_BY);
        const lineStaying = stacked ? staying : 1;
        for (let i = 0; i < LINE_COUNT; i += 1) lineOpacities[i] *= fade * lineStaying;
        labels.update(
          view,
          size.width,
          size.height,
          layers.lifts,
          lineOpacities,
          // With "reduce motion" the picture jumps between two states; the heading still follows the page.
          headingOpacityAt(calm ? scroll.progress() : t) * staying,
          scroll.past(),
        );
      }
      return moving;
    },
    dispose() {
      scroll.dispose();
      labels.dispose();
      inner.dispose();
      light.share = 0;
    },
  };
}
