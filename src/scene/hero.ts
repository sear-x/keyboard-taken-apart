import { Scene, type Object3D } from 'three';
import { createApartSection, type ApartSection } from '../apart/section';
import { isCapture } from '../app/capture';
import { createShaderBuild } from '../app/shader-build';
import type { Clock } from '../app/clock';
import { prefersReducedMotion } from '../app/reduced-motion';
import { createStage } from '../app/renderer';
import '../app/review';
import type { Surface } from '../app/surface';
import { createRecolour, RECOLOUR } from '../colour/recolour';
import { fitWave, type RoomWave } from '../colour/room';
import { createInsideSection, type InsideSection } from '../inside/section';
import { createBoardPointer } from '../input/board-pointer';
import type { KeyInput } from '../input/keys';
import { COLOURWAYS, type Colourway } from '../keyboard/colourways';
import { createKeyboard } from '../keyboard/keyboard';
import { CapMove } from '../keyboard/keycaps';
import { KEYS } from '../keyboard/layout';
import { CASE_HALF } from '../keyboard/shape';
import { LEGEND_FONT_QUERY } from '../keyboard/legends';
import { CASE_COLOURS } from '../keyboard/materials';
import { createContactShadow } from '../lighting/contact-shadow';
import { createLightRig } from '../lighting/light-rig';
import type { OcclusionDraw } from '../lighting/occlusion-pass';
import { createStudioLighting } from '../lighting/studio';
import { DEFAULT_LOOK, type Look } from '../look/variants';
import { createSwapSection, type SwapSection } from '../swap/section';
import { HoverLift } from '../typing/hover';
import { KeyPresses, PRESS } from '../typing/key-press';
import { applyView, createCamera } from './camera';
import { pickKey, pointOnBoard, pointOnScreen } from './pick';
import type { CameraStop, Section } from './sections';
import type { SolvedView } from './view';

/**
 * The opening draws its lines with plain WebGL on the same canvas, between and on top of three.js's
 * own work. three.js keeps a record of the graphics state, so it must be told each time someone
 * else has drawn. The opening calls `afterDraw` after every drawing of its own.
 */
export interface OverlayHook {
  afterDraw(): void;
  /**
   * For browsers that cannot build shaders while anything is drawn (app/shader-build.ts): resolves
   * once the opening's drawing is complete, and from then nothing is drawn to the canvas until
   * `resume` is called.
   */
  quiet(): Promise<void>;
  resume(): void;
}

export interface Hero {
  /**
   * Move every section of the page forward one frame: each reads where the page is and follows
   * it. Call once per frame, before the camera view is solved, since the view depends on it.
   * `free` is false while the opening is still running: nothing down the page moves until the
   * board is solid. Returns the whole picture's opacity (below 1 only in a "reduce motion" fade).
   */
  step(clock: Clock, free: boolean, aspect: number): number;
  /** Each section's claims on the camera after `step`, in page order (scene/sections.ts). */
  readonly stops: readonly CameraStop[];
  /** Update and draw one frame from the given camera view. Returns true while anything is still moving. */
  frame(clock: Clock, view: SolvedView): boolean;
  /**
   * The first few frames each draw one more part of the board for the first time (see `frame`).
   * The opening draws this many frames unseen before it lets the board show.
   */
  readonly warmFrames: number;
  /**
   * Resolves when the board can be drawn without holding up the page: its shaders have been built
   * in the background and the lighting is made. Until then `frame` must not be called.
   */
  drawable: Promise<void>;
  /** Resolves when late-arriving parts (legend font, review-only options) are in. */
  ready: Promise<void>;
  /**
   * Change the board's colours. (x, y) is the point on the screen the change was asked from, in
   * CSS pixels: the change spreads from there. With `animate` false the board simply changes.
   * Returns the wave as the screen shows it, for the room to change in step, or null when no
   * wave is travelling.
   */
  setColourway(name: Colourway, x: number, y: number, animate: boolean): RoomWave | null;
  /** Stop listening to the page and give back what was taken from the graphics card. */
  dispose(): void;
}

/** If the shaders are not built after this long, stop waiting and let the first frame build them. */
const SHADER_WAIT_MS = 8000;

/**
 * The keyboard under the studio lighting, and everything on the page that acts on it: typing and
 * the pointer here, and one section per part of the page below the first screen (apart/, swap/).
 * This file owns the things they share (the board, the camera, the light, the one drawing of the
 * frame) and blends between the sections; it does not know what any of them does.
 *
 * Building is the heavy part of start-up, in two parts:
 *  - What must run on the page's own thread: the model, the legends, and asking for every shader.
 *    That is done by the time this function returns. `pause` is awaited between the pieces so a
 *    frame is drawn in between: the opening's drawing is moving the whole time (M4 round, item 3).
 *  - What the browser can do in the background: building the shaders. `drawable` resolves when
 *    that is finished and the lighting has been made with them.
 * `requestFrame` asks the loop for a redraw when something changes outside a frame.
 * `overlay.afterDraw` is filled in here as soon as the renderer exists.
 */
export async function createHero(
  surface: Surface,
  keys: KeyInput,
  look: Look,
  colourway: Colourway,
  requestFrame: () => void,
  pause: () => Promise<void>,
  overlay: OverlayHook,
): Promise<Hero> {
  const stage = createStage(surface);
  const { renderer, quality } = stage;
  overlay.afterDraw = () => renderer.resetState();
  const scene = new Scene();
  performance.mark('build:renderer');
  await pause();

  renderer.shadowMap.enabled = quality.keyShadows;
  const lighting = createStudioLighting(renderer, quality.keyShadows);
  scene.environment = lighting.environment;
  scene.environmentIntensity = lighting.fill;
  scene.add(lighting.key, lighting.rim);
  performance.mark('build:lights');
  await pause();

  const colours: { alpha: number; mod: number; accent: number; case: number } = { ...COLOURWAYS[colourway] };
  // Review builds can ask for another case finish (the M1 comparison, D-026).
  if (__REVIEW__ && look.finish !== DEFAULT_LOOK.finish) colours.case = CASE_COLOURS[look.finish];
  const keyboard = await createKeyboard(renderer, quality, { colours, brass: look.brass, switchLook: look.switch }, pause);
  if (look.view === 'underside') {
    // Turned over to show the weight.
    keyboard.root.rotation.x = Math.PI;
    keyboard.root.position.y = keyboard.height - 8;
  }
  keyboard.root.traverse((object) => {
    object.castShadow = true;
    object.receiveShadow = true;
  });
  scene.add(keyboard.root);
  const recolour = createRecolour(keyboard, colourway);
  performance.mark('build:keyboard');
  await pause();

  // The legends' picture goes to the graphics card now, in a pause of its own, not in the first frame.
  renderer.initTexture(keyboard.legends.texture);
  renderer.resetState();
  const shadow = createContactShadow(
    keyboard.root,
    keyboard.halfWidth * 2,
    keyboard.halfDepth * 2,
    quality.contactShadowSize,
    { reach: 45, margin: 70 },
  );
  scene.add(shadow.object);
  // The shadow under the board is drawn after the first frame, not before it: the board appears
  // sooner, and the shadow joins it one frame later.
  shadow.object.visible = false;
  let shadowStale = true;
  let framesDrawn = 0;

  const camera = createCamera();
  let occlusion: OcclusionDraw | null = null;
  stage.onResize((width, height) => {
    occlusion?.setSize(width, height, renderer.getPixelRatio());
  });

  // One owner for the main light's shadows; the sections below only state what they need.
  const rig = createLightRig(lighting.key, keyboard, quality.keyShadows);

  let disposed = false;
  // The browser can take the graphics context away and give it back at any moment, including
  // while the board is still being built (M1 review, finding 11; M2 review, findings 11 and 15).
  let isDrawable = false;
  let contextWasLost = false;
  stage.onLost(() => {
    contextWasLost = true;
  });
  // Everything that was a picture drawn on the graphics card is gone and has to be made again.
  // Before the board is drawable there is nothing to remake yet: the build below carries on.
  stage.onRestore(() => {
    if (!isDrawable || disposed) return;
    if (look.environment === 'studio') scene.environment = lighting.rebuild(true);
    else rig.touch();
    keyboard.legends.texture.needsUpdate = true;
    shadowStale = true;
    requestFrame();
  });

  // The sections of the page, top to bottom. Close-up review views have no page text and no sections.
  const sections: Section[] = [];
  let apart: ApartSection | null = null;
  let swap: SwapSection | null = null;
  let inside: InsideSection | null = null;
  if (look.view === 'hero') {
    const apartElement = document.querySelector<HTMLElement>('.apart');
    if (apartElement) {
      apart = createApartSection({ keyboard, renderer, scene, camera, rig, size: stage.size, element: apartElement, requestFrame });
    }
    const swapElement = document.querySelector<HTMLElement>('.swap');
    if (apart && swapElement) {
      const above = apart;
      swap = createSwapSection({ keyboard, rig, element: swapElement, whole: () => above.together, requestFrame });
    }
    // The close-up of one switch follows the last board screen, and takes its key from it.
    const insideElement = document.querySelector<HTMLElement>('.inside');
    if (swap && insideElement) {
      inside = createInsideSection({ keyboard, swap, switchLook: look.switch, element: insideElement, size: stage.size, requestFrame });
    }
    if (apart) sections.push(apart);
    if (swap) sections.push(swap);
    if (inside) sections.push(inside);
  }
  const stops: CameraStop[] = sections.flatMap((section) => section.stops);

  // Typing and the pointer.
  const presses = new KeyPresses(KEYS.length);
  const hover = new HoverLift();
  /** How firmly the caps sit on their switches this frame, 1..0: a cap lifted clear has nothing under it to press. */
  let seated = 1;
  const moveKey = (index: number, travel: number): void => {
    const shown = travel * seated;
    keyboard.keycaps.move(index, CapMove.Travel, shown);
    keyboard.switches.setTravel(index, shown);
    keyboard.keycaps.setShade(index, shown / PRESS.travel);
  };
  const liftKey = (index: number, lift: number): void => keyboard.keycaps.move(index, CapMove.Hover, lift);
  let lastView: SolvedView | null = null;
  let solid = false;
  const pointer = createBoardPointer(
    (x, y) =>
      lastView && solid && seated >= 1 && !inside?.engaged ? pickKey(lastView, x, y, stage.size.width, stage.size.height, swap?.raised) : -1,
    requestFrame,
  );

  // The legend face is asked for at the very start of the page, so it is normally in before the
  // keycaps are built and the legends were drawn once, above. If it is late, draw when it lands.
  const legendsReady = document.fonts
    .load(LEGEND_FONT_QUERY)
    .then(() => {
      if (!keyboard.legends.drawn) keyboard.legends.draw();
    })
    .catch(() => undefined);

  // Review-only options (see look/variants.ts). `__REVIEW__` is fixed at build time, so the real
  // build contains none of this code or the files it loads (see app/review.ts).
  let reviewReady: Promise<unknown> = Promise.resolve();
  if (__REVIEW__) {
    const environment =
      look.environment === 'studio'
        ? Promise.resolve()
        : import('../lighting/hdri').then(async (hdri) => {
            scene.environment =
              look.environment === 'hybrid'
                ? await hdri.loadHybridEnvironment(renderer, quality.environmentSize)
                : await hdri.loadHdriEnvironment();
          });
    const pass = look.occlusion
      ? import('../lighting/occlusion-pass').then(async ({ createOcclusionDraw }) => {
          occlusion = await createOcclusionDraw(renderer, scene, camera);
          occlusion.setSize(stage.size.width, stage.size.height, renderer.getPixelRatio());
        })
      : Promise.resolve();
    reviewReady = Promise.all([environment, pass]);
  }

  const ready = Promise.all([legendsReady, reviewReady]).then(() => requestFrame());

  // Ask for every shader now; the browser builds them in the background where it can.
  performance.mark('build:scene');
  await pause();
  const shaderBuild = createShaderBuild(renderer, () => renderer.resetState());
  const shaders = (async () => {
    if (!shaderBuild.background) await overlay.quiet();
    try {
      // All at once: asked for together they build side by side (measured in Firefox: 2.3 s
      // together, 3.4 s as two batches).
      performance.mark('build:asking');
      await shaderBuild.ask(scene, camera);
      await lighting.prepare(shaderBuild);
      await shadow.prepare(shaderBuild);
      await shaderBuild.built();
    } finally {
      overlay.resume();
    }
  })().catch(() => undefined);
  renderer.resetState();
  performance.mark('build:asked');

  const drawable = (async () => {
    // A lost context never reports its shaders as built, so the wait also ends when the context
    // goes, or after a generous time. Either way the first frame builds whatever is missing.
    await Promise.race([
      shaders,
      new Promise<void>((resolve) => stage.onLost(resolve)),
      new Promise<void>((resolve) => setTimeout(resolve, SHADER_WAIT_MS)),
    ]);
    if (surface.gl.isContextLost()) await new Promise<void>((resolve) => stage.onRestore(resolve));
    performance.mark('build:shaders');
    await pause();

    // (A review-only lighting option may already have put its own environment in place.)
    if (scene.environment === lighting.environment) scene.environment = lighting.rebuild(contextWasLost);
    renderer.resetState();
    performance.mark('build:lighting');
    isDrawable = true;
  })();

  // The first drawing of a part sends its shapes to the graphics card, and the first drawing of
  // the shadows draws everything again from the light. All of that in one frame was a stall of a
  // tenth of a second on a slow machine, in the middle of the opening. So the first frames each
  // add one thing: the case, the plate and switches, the keycaps, then the shadows. The opening
  // keeps the board unseen until they are done.
  const warmOrder = keyboard.warmOrder;
  const warmFrames = isCapture() ? 1 : warmOrder.length + 1;
  const showUpTo = (count: number): void => {
    warmOrder.forEach((group: readonly Object3D[], index) => {
      for (const object of group) object.visible = index < count;
    });
  };

  return {
    drawable,
    ready,
    stops,
    warmFrames,
    setColourway(name, x, y, animate) {
      const { width, height } = stage.size;
      const origin = lastView ? pointOnBoard(lastView, x, y, width, height) : null;
      const waved = animate && framesDrawn > 0;
      recolour.set(name, origin, look.recolour, waved);
      requestFrame();
      if (!waved || !lastView || !origin || look.recolour !== 'wave' || prefersReducedMotion()) return null;
      // The wave as the screen shows it: for points all over the board, where each is on screen
      // from the place the change was asked, and when the wave reaches it. The room's front is
      // fitted to those (colour/room.ts), so it crosses the board with the keys' change of colour.
      const samples: Array<[number, number, number]> = [];
      for (const fx of [-1, -0.5, 0, 0.5, 1]) {
        for (const fz of [-1, 0, 1]) {
          const px = fx * CASE_HALF.width;
          const pz = fz * CASE_HALF.depth;
          const [sx, sy] = pointOnScreen(lastView, px, pz, width, height);
          samples.push([sx - x, sy - y, Math.hypot(px - origin[0], pz - origin[1]) / RECOLOUR.wave.speed]);
        }
      }
      // A key turns colour at the bottom of its dip, half its own time after the wave reaches it.
      return fitWave(samples, RECOLOUR.wave.key * 0.5);
    },
    dispose() {
      disposed = true;
      for (const section of sections) section.dispose();
      pointer.dispose();
      shadow.dispose?.();
      lighting.dispose();
      renderer.dispose();
    },
    step(clock, free, aspect) {
      solid = free;
      for (const section of sections) section.step(clock, free, aspect);
      seated = apart?.seated ?? 1;
      return apart?.fade ?? 1;
    },
    frame(clock, view) {
      const calm = prefersReducedMotion();
      lastView = view;
      applyView(camera, view);
      if (framesDrawn < warmFrames) showUpTo(warmFrames === 1 ? warmOrder.length + 1 : framesDrawn + 1);

      let moving = false;
      for (const section of sections) if (section.update(clock, view)) moving = true;

      // Releases before presses: see input/key-queue.ts. In "every switch pulls out" a key press
      // pulls that key's switch instead of pressing the key.
      const swapping = swap?.live ?? false;
      const typed = keys.sample();
      const pointed = pointer.sample();
      // In the close-up, any key presses the one switch being shown.
      const close = inside?.engaged ?? false;
      for (const index of typed.released) {
        presses.release(index);
        inside?.hold(index, false);
      }
      for (const index of pointed.released) presses.release(index);
      for (const index of typed.pressed) {
        if (close) inside!.hold(index, true);
        else if (swapping) swap!.toggle(index);
        else presses.press(index);
      }
      for (const index of pointed.clicked) {
        if (swapping) swap!.toggle(index);
        else presses.press(index);
      }
      // A finger's press shows at once; whether it was a tap is only known when it lifts.
      for (const index of pointed.pressed) presses.press(index);
      if (swapping) for (const index of pointed.tapped) swap!.toggle(index);

      if (presses.step(clock.delta, calm, moveKey)) moving = true;
      hover.set(seated >= 1 ? pointer.hover : -1);
      if (hover.step(clock.delta, liftKey)) moving = true;
      if (recolour.step(clock.delta, calm)) moving = true;
      keyboard.switches.setCover(seated);

      // Any key or switch that moved changes the shadows it casts on its neighbours.
      const capsMoved = keyboard.keycaps.commit();
      const switchesMoved = keyboard.switches.commit();
      if (capsMoved || switchesMoved) rig.touch();
      rig.apply();
      // The shadows are drawn for the first time on the last of the first frames, on their own.
      // (The light itself is left alone: switching its shadows off for a frame would make every
      // material need a second shader, built on the spot. That was a stall of its own.)
      if (quality.keyShadows && framesDrawn < warmFrames) lighting.key.shadow.needsUpdate = framesDrawn === warmFrames - 1;

      const shadowDue = shadowStale && framesDrawn >= warmFrames;
      if (shadowDue) {
        shadow.update(renderer, scene);
        shadow.object.visible = true;
        shadowStale = false;
      }
      if (occlusion) occlusion.render();
      else renderer.render(scene, camera);
      if (window.__stats) {
        window.__stats.calls = renderer.info.render.calls;
        window.__stats.triangles = renderer.info.render.triangles;
      }
      framesDrawn += 1;
      if (framesDrawn <= 2) performance.mark(`build:frame-${framesDrawn}`);
      // The camera may have moved under a resting mouse.
      if (moving) pointer.refresh();

      // `shadowStale` still set means the first frames are still going: ask for one more.
      return moving || typed.more || shadowStale;
    },
  };
}
