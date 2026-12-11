import type { Camera, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * Building the shaders the solid board needs, without the picture standing still meanwhile.
 *
 * Chromium and Safari build shaders on another thread: ask for all of them at once and go on
 * drawing. Firefox (measured, version 162 on Windows) builds them one after another on the same
 * queue every drawing command goes through, so any frame drawn after asking waits for all of them.
 * On a first visit that was a half-drawn outline standing still for over a second (owner's testing
 * after M4, item 1). What Firefox does allow, also measured: if nothing is drawn to the canvas
 * while they build, the page itself stays free, and a marker placed in the queue says when the
 * last one is done without waiting for it. So there the shaders are asked for only once the
 * drawing is complete, nothing is drawn while they build (the opening moves the canvas itself in
 * that time; opening/director.ts), and drawing starts again when the marker comes back.
 */

/** True where shaders build off to the side and drawing can carry on meanwhile. No three.js in this, so the first script can ask too. */
export function buildsInBackground(gl: WebGL2RenderingContext): boolean {
  return gl.getExtension('KHR_parallel_shader_compile') !== null;
}

/** How often the marker is looked at, and when to stop waiting for it (a lost context never returns it). */
const POLL_MS = 16;
const GIVE_UP_MS = 8000;

export interface ShaderBuild {
  readonly background: boolean;
  /**
   * Ask for the shaders these objects need. `scene` supplies the lights and environment they will
   * be drawn with, when `root` is not itself the scene; `into` is what they will be drawn into,
   * when that is not the screen. Where shaders build in the background this resolves when they are
   * ready; elsewhere it resolves at once and `built` says when.
   */
  ask(root: Object3D, camera: Camera, scene?: Scene, into?: WebGLRenderTarget): Promise<void>;
  /** Everything asked for so far is built. Where that needs it, nothing may be drawn until this resolves. */
  built(): Promise<void>;
  /**
   * For work done after the opening, when the visitor may be scrolling: ask for one new shader at
   * a time and let `pause` pass between them, so no single wait is longer than one shader.
   */
  askOneAtATime(root: Object3D, camera: Camera, scene: Scene, pause: () => Promise<void>): Promise<void>;
}

export function createShaderBuild(renderer: WebGLRenderer, afterEach: () => void): ShaderBuild {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const background = buildsInBackground(gl);

  const request = (root: Object3D, camera: Camera, scene: Scene | undefined, into: WebGLRenderTarget | undefined, wait: boolean) => {
    // Which shader a material gets depends on what is being drawn into.
    const previous = renderer.getRenderTarget();
    if (into) renderer.setRenderTarget(into, 0);
    const result = wait ? renderer.compileAsync(root, camera, scene) : (renderer.compile(root, camera, scene), null);
    if (into) renderer.setRenderTarget(previous);
    afterEach();
    return result;
  };

  return {
    background,
    async ask(root, camera, scene, into) {
      await request(root, camera, scene, into, background);
    },
    built() {
      if (background) return Promise.resolve();
      const marker = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!marker) return Promise.resolve();
      // Firefox (measured, version 162 on Windows) only looks at whether a marker has come back
      // about once a second, or when more commands arrive after it. Left alone, the marker was
      // reported about 1.1 s late every time, even with nothing to build: nearly half of the
      // opening's wait (owner's testing: "too slow, make it like half the time"; D-138). An empty
      // question to the graphics card, sent after the marker and again at each look, is such a
      // command: it draws nothing, the page does not wait for it, and the marker is then reported
      // within a frame of the last shader being built. (Asking for the question's answer, or
      // "finish", also works but makes the page wait: the picture stood still for a second.)
      const nudge = gl.createQuery();
      const poke = (): void => {
        if (!nudge) return;
        gl.beginQuery(gl.ANY_SAMPLES_PASSED, nudge);
        gl.endQuery(gl.ANY_SAMPLES_PASSED);
        // No "flush" with it: the browser sends commands on at the end of each task anyway, and
        // one flush in sixty made the page wait a fifth of a second (measured).
      };
      poke();
      const started = performance.now();
      return new Promise<void>((resolve) => {
        const look = (): void => {
          const state = gl.isContextLost() ? gl.WAIT_FAILED : gl.clientWaitSync(marker, 0, 0);
          if (state === gl.TIMEOUT_EXPIRED && performance.now() - started < GIVE_UP_MS) {
            poke();
            setTimeout(look, POLL_MS);
            return;
          }
          gl.deleteSync(marker);
          if (nudge) gl.deleteQuery(nudge);
          resolve();
        };
        setTimeout(look, POLL_MS);
      });
    },
    async askOneAtATime(root, camera, scene, pause) {
      if (background) {
        await request(root, camera, scene, undefined, true);
        return;
      }
      const parts: Object3D[] = [];
      root.traverse((object) => {
        if ('material' in object && 'geometry' in object) parts.push(object);
      });
      const programs = renderer.info.programs ?? [];
      for (const part of parts) {
        const before = programs.length;
        // Only this object: its children are in the list themselves.
        const children = part.children;
        part.children = [];
        try {
          request(part, camera, scene, undefined, false);
        } finally {
          part.children = children;
        }
        if (programs.length > before) await pause();
      }
    },
  };
}
