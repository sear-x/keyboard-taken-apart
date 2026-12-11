import { Color, Fog, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Quality } from '../app/quality';

/** The colour of the empty studio. Matches `--backdrop` in style.css. */
export const BACKDROP = 0x0e0f11;

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** Width divided by height of the picture right now. */
  aspect(): number;
  /** Ask for the picture to be drawn again on the next frame. */
  invalidate(): void;
  /**
   * Start the frame loop. `update` runs every frame and returns true if something moved; the
   * picture is only redrawn when it did, or when `invalidate` was called (a still page costs nothing).
   */
  run(update: (milliseconds: number) => boolean): void;
}

export function createStage(canvas: HTMLCanvasElement, quality: Quality): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
  // Neutral keeps the keycaps' own colours; the filmic curves shift cream toward grey.
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = quality.keyShadows;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color(BACKDROP);
  // The floor fades into the backdrop with distance, so there is no horizon line.
  scene.fog = new Fog(BACKDROP, 700, 2600);

  // Millimetres: the board is about 330 wide, and the camera stands 0.5 to 2 metres away.
  const camera = new PerspectiveCamera(30, 1, 20, 8000);

  let dirty = true;
  const resize = (): void => {
    // The canvas's own size on the page, which is narrower than the window by the scrollbar.
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  resize();
  // Watches the canvas itself, so a scrollbar appearing counts as well as the window changing.
  new ResizeObserver(resize).observe(canvas);

  return {
    renderer,
    scene,
    camera,
    aspect: () => camera.aspect,
    invalidate: () => {
      dirty = true;
    },
    run(update) {
      renderer.setAnimationLoop((milliseconds: number) => {
        const moved = update(milliseconds);
        if (!moved && !dirty) return;
        dirty = false;
        renderer.render(scene, camera);
      });
    },
  };
}
