import { NeutralToneMapping, WebGLRenderer } from 'three';
import type { Quality } from './quality';
import type { Surface } from './surface';

export interface Stage {
  renderer: WebGLRenderer;
  quality: Quality;
  /** Canvas size in CSS pixels. */
  size: { width: number; height: number };
  /** Called after every size or pixel-density change, and once immediately. */
  onResize(listener: (width: number, height: number) => void): void;
  /** Called when the browser takes the graphics context away. */
  onLost(listener: () => void): void;
  /** Called when the browser hands the graphics context back after losing it. */
  onRestore(listener: () => void): void;
}

/**
 * Gives three.js the canvas and context that are already on screen (app/surface.ts). Nothing is
 * created or resized here, so the picture the opening has drawn so far is not disturbed.
 */
export function createStage(surface: Surface): Stage {
  const renderer = new WebGLRenderer({ canvas: surface.canvas, context: surface.gl });
  // Reading a shader's error log makes the page wait for that shader to finish building, which
  // Firefox cannot do in the background. Visitors do not need the log; review builds keep it.
  renderer.debug.checkShaderErrors = __REVIEW__;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;

  // Registered before any scene listener, so the renderer is the right size when they run.
  surface.onResize((width, height) => {
    renderer.setPixelRatio(surface.size.pixelRatio);
    renderer.setSize(width, height, false);
  });

  // three.js sets itself up again when the context returns, in its own listener on the canvas.
  // Anything that draws through three.js has to run after that, so these listeners are attached
  // here, after the renderer's, and not through the surface (whose listener was attached first
  // and so runs first, while three.js still holds things from the old context).
  const restoreListeners: Array<() => void> = [];
  surface.canvas.addEventListener('webglcontextrestored', () => {
    for (const listener of restoreListeners) listener();
  });

  return {
    renderer,
    quality: surface.quality,
    size: surface.size,
    onResize: surface.onResize,
    onLost: surface.onLost,
    onRestore: (listener) => restoreListeners.push(listener),
  };
}
