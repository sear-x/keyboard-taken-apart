import { Group, type Camera, type Mesh, type MeshStandardMaterial, type Scene, type WebGLRenderer } from 'three';
import { isCapture } from '../app/capture';
import { createShaderBuild } from '../app/shader-build';
import type { Keyboard } from '../keyboard/keyboard';

/** How long after it is first asked for the build waits, when nobody is waiting for it yet: the camera has settled by then. */
const AFTER_MS = 500;
/** Each step of the build waits for an idle moment, but not longer than this. */
const IDLE_LIMIT_MS = 300;

export interface InnerBuild {
  /** Start building, once. `wanted` says the visitor is already waiting for these parts. */
  ask(wanted: boolean): void;
  readonly asked: boolean;
  dispose(): void;
}

/**
 * Builds the parts nobody can see while the board is together (the foams, the circuit board, what
 * is fixed inside the case), after the opening, when nothing is moving.
 *
 * They are built apart from the scene, so that nothing draws them before they are ready: a part
 * drawn before its shaders are built makes the browser build them there and then, which was a
 * stall of a fifth of a second in the middle of a scroll (M3 review, finding 4). One step per idle
 * moment, so no single task holds the page long enough to be felt (the steps themselves are cut
 * small in keyboard/keyboard.ts; M4 round, item 15).
 */
export function createInnerBuild(
  keyboard: Keyboard,
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  onReady: () => void,
): InnerBuild {
  const inner = new Group();
  // One new shader per frame where the browser cannot build them in the background (app/shader-build.ts).
  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const shaders = createShaderBuild(renderer, () => renderer.resetState());
  let asked = false;
  let cancelled = false;
  let timer = 0;

  const steps: Array<() => void> = keyboard.innerSteps.map((step) => () => {
    const object = step();
    if (!object) return;
    object.traverse((child) => {
      child.castShadow = true;
      child.receiveShadow = true;
    });
    inner.add(object);
  });
  /** Send the new parts' pictures to the graphics card now, not in the first frame that shows them. */
  const sendPictures = (): void => {
    inner.traverse((child) => {
      const material = (child as Mesh).material as MeshStandardMaterial | undefined;
      for (const picture of [material?.map, material?.roughnessMap]) if (picture) renderer.initTexture(picture);
    });
    renderer.resetState();
  };
  const ready = (): void => {
    if (cancelled) return;
    keyboard.attachInner();
    onReady();
  };

  return {
    get asked() {
      return asked;
    },
    ask(wanted) {
      if (asked) return;
      asked = true;
      if (isCapture()) {
        // Review capture steps time itself: everything is in place before the next stepped frame.
        for (const step of steps) step();
        ready();
        return;
      }
      // The last step asks for the new shaders, built in the background as if the parts were
      // already in the scene; a failure there only means the first frame builds them.
      const queue = [...steps, sendPictures, () => void shaders.askOneAtATime(inner, camera, scene, nextFrame).then(ready, ready)];
      const count = queue.length;
      const idle = (run: () => void): void => {
        if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: IDLE_LIMIT_MS });
        else timer = window.setTimeout(run, 0);
      };
      const next = (): void => {
        if (cancelled) return;
        queue.shift()?.();
        performance.mark(`inner:${count - queue.length}`);
        if (queue.length > 0) idle(next);
      };
      timer = window.setTimeout(() => idle(next), wanted ? 0 : AFTER_MS);
    },
    dispose() {
      cancelled = true;
      clearTimeout(timer);
    },
  };
}
