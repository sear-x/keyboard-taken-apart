import { getQuality, type Quality } from './quality';

/**
 * The one canvas and its WebGL context, set up without three.js so the opening's line drawing can
 * be on screen before the 3D library has downloaded. three.js is later given this same context
 * (app/renderer.ts): one canvas, one context, from the first frame to the last.
 */
export interface Surface {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  quality: Quality;
  /** Canvas size in CSS pixels, and the pixel density in use (already capped for this device). */
  size: { width: number; height: number; pixelRatio: number };
  /** Called after every size or pixel-density change, and once immediately. */
  onResize(listener: (width: number, height: number) => void): void;
  /** Called after a size change, once every `onResize` listener has adjusted to it. Not called on registration. */
  onResized(listener: () => void): void;
  /** Called when the browser takes the graphics context away. Nothing can be drawn until it returns. */
  onLost(listener: () => void): void;
  /** Called when the browser hands the graphics context back after losing it. */
  onRestore(listener: () => void): void;
}

/**
 * Returns null when the browser cannot give us WebGL 2 at all. The page text is complete without
 * the canvas, so the caller just leaves the canvas out.
 */
export function createSurface(canvas: HTMLCanvasElement, capture: boolean): Surface | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true, // the page background shows through; no second copy of the colour to keep in sync
      premultipliedAlpha: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      // Screenshots taken between frames need the last frame kept. Only on for review capture.
      preserveDrawingBuffer: capture,
    });
  } catch {
    gl = null;
  }
  if (!gl) return null;

  const quality = getQuality();
  const size = { width: 0, height: 0, pixelRatio: 1 };
  const resizeListeners: Array<(width: number, height: number) => void> = [];
  const resizedListeners: Array<() => void> = [];
  const lostListeners: Array<() => void> = [];
  const restoreListeners: Array<() => void> = [];

  const resize = () => {
    size.width = canvas.clientWidth;
    size.height = canvas.clientHeight;
    size.pixelRatio = Math.min(window.devicePixelRatio, quality.maxPixelRatio);
    // The same rounding three.js uses, so handing the canvas over never changes its size.
    canvas.width = Math.floor(size.width * size.pixelRatio);
    canvas.height = Math.floor(size.height * size.pixelRatio);
    for (const listener of resizeListeners) listener(size.width, size.height);
    for (const listener of resizedListeners) listener();
  };

  new ResizeObserver(resize).observe(canvas);

  // Pixel density changes without a resize when the window moves to another screen or the page is zoomed.
  const watchDensity = () => {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        resize();
        watchDensity();
      },
      { once: true },
    );
  };
  watchDensity();

  // The browser may take the graphics context away (memory pressure, a driver reset, a long sleep).
  // Saying "we can take it back" is required for it to be restored.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    for (const listener of lostListeners) listener();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    for (const listener of restoreListeners) listener();
  });

  resize();

  return {
    canvas,
    gl,
    quality,
    size,
    onResize(listener) {
      resizeListeners.push(listener);
      listener(size.width, size.height);
    },
    onResized(listener) {
      resizedListeners.push(listener);
    },
    onLost(listener) {
      lostListeners.push(listener);
    },
    onRestore(listener) {
      restoreListeners.push(listener);
    },
  };
}
