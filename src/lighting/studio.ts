import type { ShaderBuild } from '../app/shader-build';
import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  HalfFloatType,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type Texture,
  WebGLCoordinateSystem,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

/**
 * A photo studio built from glowing panels and turned into an environment map
 * (DECISIONS.md D-024). Metal shows whatever surrounds it, so the panels are placed for what the
 * keyboard should reflect: a broad soft top light, a long strip behind it to draw a line of light
 * along the chamfers, a side panel for shape, and a pale floor like a paper sweep.
 *
 * Distances are in metres-ish units of its own; only directions matter to an environment map.
 */
export interface Lighting {
  /**
   * The environment map. Until `rebuild` is first called this is an empty stand-in of the same
   * kind and size, which is enough to build the board's shaders against (see scene/hero.ts).
   */
  environment: Texture;
  /**
   * The main light: a direct light from the softbox direction. It is what gives the board a lit
   * side and a shaded side, and it casts the keycaps' shadows on each other.
   */
  key: DirectionalLight;
  /** A cooler light from behind on the other side: a bright edge on whatever the key leaves dark. */
  rim: DirectionalLight;
  /**
   * How much of the environment's light the scene takes (`scene.environmentIntensity`). Below 1,
   * so the soft light from everywhere fills the shadows without flattening them (D-098).
   */
  fill: number;
  /**
   * Start building, in the background, the shaders that making the environment needs. Without
   * this the first `rebuild` freezes the page for about a fifth of a second, nearly all of it spent
   * waiting for those shaders (M2 review, finding 10). Resolves when they are ready.
   */
  prepare(shaders: ShaderBuild): Promise<void>;
  /**
   * Make the environment and return it. Also needed after the browser takes the graphics context
   * away and gives it back: the environment is a picture drawn on the graphics card, and it is
   * lost with the context (say so with `contextWasLost`, so the old one is not deleted from a
   * context that no longer has it). Also asks for the key light's shadow to be redrawn.
   */
  rebuild(contextWasLost: boolean): Texture;
  dispose(): void;
}

interface Panel {
  size: [number, number, number];
  position: [number, number, number];
  /** Linear brightness; above 1 is brighter than white paper. */
  intensity: number;
  tint?: number;
}

const PANELS: Panel[] = [
  // Overhead softbox, behind and to the left of the board: the main light.
  { size: [6, 0.1, 4], position: [-2.5, 6, -3], intensity: 2.6 },
  // Long strip, low and behind: the line of light along the back chamfer and the cap edges.
  { size: [12, 0.45, 0.1], position: [0, 2.0, -8], intensity: 16 },
  // Side panel, camera left.
  { size: [0.1, 3.5, 5], position: [-8, 2.5, 0], intensity: 2.6 },
  // Warm fill from the camera side: what the front wall reflects. Bright enough that the wall
  // reads as lit graphite with a gradient down it, not a black slab (M2 review, finding 2).
  { size: [10, 3, 0.1], position: [1, 2.6, 9], intensity: 1.7, tint: 0xfff0dc },
  // A white card lying on the table in front of the board. The front wall is nearly upright and
  // the camera looks down at it, so what the wall mirrors is the table just in front: without
  // this card that is plain floor, and the wall is one flat dark tone.
  { size: [16, 0.1, 2.6], position: [0, -1.1, 3.6], intensity: 4.6 },
  // High card over the camera: what the front and right chamfers reflect.
  { size: [14, 0.1, 3], position: [0, 6.5, 6.5], intensity: 5 },
  // The ceiling: a dim, even bounce so no polished edge ever reflects pure black.
  { size: [40, 0.1, 40], position: [0, 12, 0], intensity: 0.5 },
  // Dark flag, camera right: gives the metal something dark to reflect, which is what shapes it.
  { size: [0.1, 5, 7], position: [8, 2.5, 0], intensity: 0.01 },
];

function buildStudio(): Scene {
  const studio = new Scene();

  const room = new Mesh(
    new SphereGeometry(30, 32, 16),
    new MeshBasicMaterial({ color: new Color(0.16, 0.16, 0.165), side: BackSide }),
  );
  studio.add(room);

  // Pale floor: light bounced back up from the sweep.
  const floor = new Mesh(new BoxGeometry(40, 0.1, 40), new MeshBasicMaterial({ color: new Color(0.7, 0.69, 0.66) }));
  floor.position.y = -1.2;
  studio.add(floor);

  for (const mesh of createPanels()) studio.add(mesh);
  return studio;
}

/** The glowing panels as meshes. `only` picks some by their index in the list above. */
export function createPanels(only?: readonly number[]): Mesh[] {
  return PANELS.filter((_panel, index) => !only || only.includes(index)).map((panel) => {
    const colour = new Color(panel.tint ?? 0xffffff).multiplyScalar(panel.intensity);
    const mesh = new Mesh(new BoxGeometry(...panel.size), new MeshBasicMaterial({ color: colour }));
    mesh.position.set(...panel.position);
    return mesh;
  });
}

/** The back strip and the high front card: the two panels that draw the lines along the chamfers. */
export const EDGE_PANELS: readonly number[] = [1, 5];

/** Turn a lit scene into an environment map, then throw the scene's meshes away. */
export function bakeEnvironment(renderer: WebGLRenderer, studio: Scene, faceSize: number): WebGLRenderTarget {
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(studio, 0.02, 0.1, 100, { size: faceSize });
  pmrem.dispose();
  studio.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      (object.material as MeshBasicMaterial).dispose();
    }
  });
  return target;
}

/**
 * The direct light stands in for the softbox where an environment map cannot: it casts the soft
 * shadows of the keycaps onto each other. Desktop only; the shadow map is redrawn only when a key
 * moves (see `Lighting.key.shadow.needsUpdate`).
 */
/**
 * The part of the scene the key light's shadow picture covers when the board is together, as seen
 * from the light (millimetres), and how dark its shadows are. Pulled apart, the stack is taller
 * than this box; apart/layers.ts widens it for as long as that lasts.
 */
export const KEY_SHADOW = { left: -190, right: 190, top: 110, bottom: -110, near: 250, far: 750, intensity: 0.8 } as const;

function createKeyLight(shadows: boolean): DirectionalLight {
  // Strength chosen so the cream cap tops stay just under white: burnt-out tops look flat
  // (M1 review, findings 2 and 4).
  const key = new DirectionalLight(0xfff8ee, KEY_STRENGTH);
  key.position.set(-250, 420, -70);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const camera = key.shadow.camera;
    camera.left = KEY_SHADOW.left;
    camera.right = KEY_SHADOW.right;
    camera.top = KEY_SHADOW.top;
    camera.bottom = KEY_SHADOW.bottom;
    camera.near = KEY_SHADOW.near;
    camera.far = KEY_SHADOW.far;
    // Not full darkness: the pale caps and plate bounce light back into each other's shadows.
    key.shadow.intensity = KEY_SHADOW.intensity;
    key.shadow.radius = 5;
    key.shadow.blurSamples = 16;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.25;
    key.shadow.autoUpdate = false;
    key.shadow.needsUpdate = true;
  }
  return key;
}

/**
 * The balance between the three sources (D-098). The key is strong and the fill held back, so a
 * surface turned from the key is clearly darker than one facing it; before, the fill was most of
 * the light and every surface sat at the same middle value (M3 review, finding 9).
 */
const KEY_STRENGTH = 2.7;
const FILL_STRENGTH = 0.7;

/** No shadows of its own: it only ever adds an edge. */
function createRimLight(): DirectionalLight {
  const rim = new DirectionalLight(0xdfe9ff, 1.5);
  rim.position.set(300, 170, -330);
  return rim;
}

/** three.js never makes an environment smaller than this many pixels a face (PMREMGenerator, r187). */
const FACE_SIZE = 256;

/**
 * An empty environment map with the same settings three.js gives a real one (PMREMGenerator,
 * r187: a cube with one prefiltered level per roughness step). The board's shaders depend on the
 * kind and size of the environment, not on its picture, so they can be built against this ahead
 * of time and used unchanged with the real one.
 */
function createStandIn(): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(FACE_SIZE, {
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: false,
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
  });
  // three.js stops three levels short of one pixel.
  const levels = Math.log2(FACE_SIZE) - 3;
  for (let level = 0; level <= levels; level += 1) {
    target.texture.mipmaps.push({ width: FACE_SIZE >> level, height: FACE_SIZE >> level } as never);
  }
  (target.texture as Texture & { isPMREMTexture?: boolean }).isPMREMTexture = true;
  return target;
}

/**
 * The materials three.js's environment maker uses inside itself. It creates them only in the
 * middle of making an environment, and builds their shaders there and then, which is the freeze.
 * To build them ahead of time we need them first: the maker is run once against a renderer that
 * draws nothing and only notes what it was asked to draw with.
 *
 * This leans on how three.js r187 happens to work. If a later version changes it, this returns
 * nothing, the freeze comes back, and `scripts/capture/startup.ts` shows it; nothing breaks.
 */
function collectBakeMaterials(): Material[] {
  const seen = new Set<Material>();
  const silent = {
    isWebGLRenderer: true,
    coordinateSystem: WebGLCoordinateSystem,
    state: { buffers: { depth: { getReversed: () => false } } },
    xr: { enabled: false },
    autoClear: true,
    autoClearColor: true,
    autoClearDepth: true,
    autoClearStencil: true,
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (colour: Color) => colour,
    setRenderTarget: () => undefined,
    clearDepth: () => undefined,
    render: (object: { material?: Material | null }) => {
      if (object.material) seen.add(object.material);
    },
  };
  try {
    const maker = new PMREMGenerator(silent as unknown as WebGLRenderer);
    maker.fromScene(new Scene(), 0.02, 0.1, 100, { size: FACE_SIZE }).dispose();
  } catch {
    return [];
  }
  return [...seen];
}

export function createStudioLighting(renderer: WebGLRenderer, shadows: boolean): Lighting {
  let target: WebGLRenderTarget = createStandIn();
  let studio: Scene | null = null;
  /** Kept alive until the first bake, so the shaders built for them are still there for it. */
  let warmed: Material[] = [];
  const key = createKeyLight(shadows);
  const rim = createRimLight();

  return {
    get environment() {
      return target.texture;
    },
    key,
    rim,
    fill: FILL_STRENGTH,
    async prepare(shaders) {
      studio = buildStudio();
      warmed = collectBakeMaterials();
      const rig = new Group();
      const box = new BoxGeometry(5, 5, 5);
      for (const material of warmed) rig.add(new Mesh(box, material));
      const camera = new PerspectiveCamera();

      // Which shader a material gets depends on what is being drawn into, so the stand-in (the
      // same kind of picture as the real environment) is the drawing target while asking.
      await shaders.ask(rig, camera, undefined, target);
      await shaders.ask(studio, camera, undefined, target);
      box.dispose();
    },
    rebuild(contextWasLost) {
      const old = target;
      target = bakeEnvironment(renderer, studio ?? buildStudio(), FACE_SIZE);
      studio = null;
      for (const material of warmed) material.dispose();
      warmed = [];
      // Deleting something from a context that has gone only produces browser warnings.
      if (!contextWasLost) old.dispose();
      if (shadows) key.shadow.needsUpdate = true;
      return target.texture;
    },
    dispose() {
      target.dispose();
    },
  };
}
