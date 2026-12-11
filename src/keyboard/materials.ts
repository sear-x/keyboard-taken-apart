import { Color, MeshStandardMaterial, type Texture } from 'three';
import { addFill } from '../opening/fill';
import { MeshPhysicalMaterial } from 'three';
import { after, APPLY_OCCLUSION_GLSL, declare, GRAIN_GLSL, type EditableShader } from './shader-chunks';
import { wellHalfExtents } from './shape';

/**
 * The inside of the case's well is baked dark, because the plate and caps normally sit in it and
 * block the light. When the board is pulled apart the well stands open: `x` (0..1) says how open,
 * and `y`, `z` are the well's half-size, so only surfaces inside it are brightened.
 */
export const WELL_OPEN = {
  value: new Float32Array([0, wellHalfExtents().hx + 0.5, wellHalfExtents().hz + 0.5]),
};

/**
 * How every surface of the board is finished, as numbers the review stage can turn (M5a storyboard
 * v3, D-167 and after). The values here are the live page's, and nothing on the live page changes
 * them: metal's grain size (cells per millimetre), how much the grain varies the tone, and a scale
 * on each metal's own grain strength; how much foam's cells vary its tone; and the two lightness
 * edges between which a keycap's legend turns from pale to dark ink.
 */
export const SURFACE = {
  grainCells: { value: 3.5 },
  grainTone: { value: 0.22 },
  grainScale: { value: 1 },
  foamTone: { value: 0.65 },
  inkEdge: { value: new Float32Array([0.17, 0.24]) },
};

const WELL_SHUT = { value: new Float32Array([0, 0, 0]) };
const NO_WAVE = { value: new Float32Array([0, 0, 0, 1]) };

/** Case finishes compared in M1 (DECISIONS.md D-026). */
export type CaseFinish = 'graphite' | 'pebble' | 'silver';

export const CASE_COLOURS: Record<CaseFinish, number> = {
  graphite: 0x33363a,
  pebble: 0x5d6063,
  silver: 0xd2d4d5,
};

export { COLOURWAYS, type Colourway } from './colourways';

export const CAP_INK = { dark: 0x2a2826, light: 0xf1eadb } as const;

/**
 * A change of case colour crosses the case as a front, in step with the keycaps changing
 * (colour/recolour.ts): `to` is the colour arriving; `wave` is where the front started (x, z on
 * the plate), how far it has got and how soft its edge is, in millimetres. A front at 0 is no
 * change at all.
 */
export const CASE_TINT = {
  to: { value: new Color(0x000000) },
  wave: { value: new Float32Array([0, 0, 0, 30]) },
  /** Every material that takes the case's colour. */
  materials: [] as MeshStandardMaterial[],
};

interface MetalOptions {
  colour: number;
  roughness: number;
  /** Bead-blast grain. Zero for machined, polished surfaces. */
  grain: number;
  /** Reads a per-vertex `ao` attribute. */
  occlusion: boolean;
  /** Fine straight tool lines along x, as a milling cutter leaves. Zero for none. */
  machined?: number;
  /** This part lines the case's well and brightens when the well stands open (see WELL_OPEN). */
  well?: boolean;
  /** This part is the case's own colour and changes with the colourway (see CASE_TINT). */
  tint?: boolean;
  name: string;
}

/** Anodised or bare aluminium. The same recipe makes the blasted body and the polished chamfers. */
export function createMetalMaterial(options: MetalOptions): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: options.colour,
    metalness: 1,
    roughness: options.roughness,
  });
  material.name = options.name;

  material.onBeforeCompile = (shader: EditableShader) => {
    shader.uniforms.uGrain = { value: options.grain };
    shader.uniforms.uKbGrainCells = SURFACE.grainCells;
    shader.uniforms.uKbGrainTone = SURFACE.grainTone;
    shader.uniforms.uKbGrainScale = SURFACE.grainScale;
    shader.uniforms.uMachined = { value: options.machined ?? 0 };
    // Whether the part carries painted-in shade is a number, not a different program: every
    // metal part then shares one program, and a browser that builds programs slowly (Firefox:
    // over a second each) has one fewer to build before the board can be shown (D-138).
    shader.uniforms.uKbUseAo = { value: options.occlusion ? 1 : 0 };
    // Only the case answers to the well opening; any other metal part made with this recipe
    // (the brass weight now, a switch's spring later) must not brighten with it.
    shader.uniforms.uKbWell = options.well ? WELL_OPEN : WELL_SHUT;
    shader.uniforms.uKbTintTo = CASE_TINT.to;
    shader.uniforms.uKbTintWave = options.tint ? CASE_TINT.wave : NO_WAVE;
    shader.vertexShader = declare(
      shader.vertexShader,
      'varying vec3 vKbPos; varying float vKbAo; attribute float ao; uniform float uKbUseAo;',
    );
    shader.vertexShader = after(
      shader.vertexShader,
      'begin_vertex',
      'vKbPos = position; vKbAo = mix(1.0, ao, uKbUseAo);',
    );
    shader.fragmentShader = declare(
      shader.fragmentShader,
      `varying vec3 vKbPos; varying float vKbAo; uniform float uGrain; uniform float uKbGrainCells; uniform float uKbGrainTone; uniform float uKbGrainScale; uniform float uMachined; uniform vec3 uKbWell; uniform vec3 uKbTintTo; uniform vec4 uKbTintWave; float kbGrainValue; float kbLineFade; ${GRAIN_GLSL}`,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'normal_fragment_maps',
      /* glsl */ `
      diffuseColor.rgb = mix(diffuseColor.rgb, uKbTintTo, smoothstep(0.0, 1.0, (uKbTintWave.z - distance(vKbPos.xz, uKbTintWave.xy)) / uKbTintWave.w) * step(0.001, uKbTintWave.z));
      kbGrainValue = 0.5;
      if (uGrain > 0.0) {
        normal = kbGrain(normal, vKbPos, uKbGrainCells, uGrain * uKbGrainScale, kbGrainValue);
        // Bead blasting also leaves the surface very slightly uneven in tone, which is what lets a
        // face in shade still read as blasted metal and not as plastic (M2 review, finding 2).
        diffuseColor.rgb *= 1.0 + (kbGrainValue - 0.5) * uKbGrainTone * uGrain;
      }
      kbLineFade = 0.0;
      if (uMachined > 0.0) {
        // Lines run along x: the surface tilts a little from line to line across z. They are far
        // finer than a pixel from most distances, and drawing them there makes a moire ripple, so
        // each set fades out before its lines get as narrow as two pixels (M2 review, finding 4).
        float kbCoarse = 1.0 - smoothstep(0.2, 0.5, fwidth(vKbPos.z * 7.0));
        float kbFine = 1.0 - smoothstep(0.2, 0.5, fwidth(vKbPos.z * 19.0));
        float kbLine = (kbNoise(vec3(vKbPos.x * 0.02, vKbPos.z * 7.0, 3.0)) - 0.5) * kbCoarse
          + 0.5 * (kbNoise(vec3(vKbPos.x * 0.05, vKbPos.z * 19.0, 9.0)) - 0.5) * kbFine;
        kbLineFade = kbCoarse;
        normal = normalize(normal + (viewMatrix * vec4(0.0, 0.0, kbLine * uMachined, 0.0)).xyz);
      }
      `,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'roughnessmap_fragment',
      `if (uMachined > 0.0) roughnessFactor = clamp(roughnessFactor + (kbNoise(vec3(vKbPos.x * 0.02, vKbPos.z * 7.0, 3.0)) - 0.5) * 0.18 * (1.0 - smoothstep(0.2, 0.5, fwidth(vKbPos.z * 7.0))), 0.05, 1.0);`,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'aomap_fragment',
      `float kbInWell = step(abs(vKbPos.x), uKbWell.y) * step(abs(vKbPos.z), uKbWell.z);
      float kbAo = mix(vKbAo, 0.4 + 0.6 * vKbAo, uKbWell.x * kbInWell);
      ${APPLY_OCCLUSION_GLSL}`,
    );
    addFill(shader);
  };
  if (options.tint) CASE_TINT.materials.push(material);
  material.customProgramCacheKey = () => 'kb-metal'; // grain, tool lines and painted shade are uniforms
  return material;
}

/** How much darker a keycap is at the bottom of its travel, 0..1. */
export const PRESS_SHADE = 0.3;

export interface CapUniforms {
  uLegends: { value: Texture | null };
  uInk: { value: Color };
  uInkLight: { value: Color };
}

export function createCapUniforms(): CapUniforms {
  return {
    uLegends: { value: null },
    uInk: { value: new Color(CAP_INK.dark) },
    uInkLight: { value: new Color(CAP_INK.light) },
  };
}

/**
 * Matte PBT keycap. Colour comes per key from the instance colour; the legend is dyed into the top
 * face from the atlas; the walls darken toward their base where neighbours block the light.
 */
export function createCapMaterial(uniforms: CapUniforms, look: 'standard' | 'soft' = 'standard'): MeshStandardMaterial {
  // `soft` (the review page, direction v5 §C 2): the same cap with a weaker, broader shine and a
  // faint sheen at grazing angles, as moulded plastic has. Today's page uses `standard`.
  const material =
    look === 'soft'
      ? new MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.55, specularIntensity: 0.5, sheen: 0.2, sheenRoughness: 0.7 })
      : new MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.56 });
  material.name = 'keycap';

  material.onBeforeCompile = (shader: EditableShader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.uKbInkEdge = SURFACE.inkEdge;

    shader.vertexShader = declare(
      shader.vertexShader,
      /* glsl */ `
      attribute vec2 capData;
      attribute vec4 legendCell;
      attribute float capPress;
      varying float vCapPress;
      varying vec2 vCapData;
      varying vec2 vLegendUv;
      varying vec3 vKbPos;
      varying vec3 vKbAcross;
      varying float vKbDish;
      `,
    );
    shader.vertexShader = after(
      shader.vertexShader,
      'begin_vertex',
      /* glsl */ `
      vCapData = capData;
      vCapPress = capPress;
      vLegendUv = legendCell.xy + uv * legendCell.zw;
      // Offset per key so no two caps show the same grain.
      vKbPos = position + vec3(legendCell.x * 733.0, legendCell.y * 419.0, 0.0);
      // The top of a real cap is dished from side to side, like a shallow gutter. The model's top
      // is flat; leaning the surface direction inward toward the middle gives the same change of
      // light across each top (M2 review, finding 3).
      vKbAcross = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
      vKbDish = uv.x - 0.5;
      `,
    );

    shader.fragmentShader = declare(
      shader.fragmentShader,
      /* glsl */ `
      varying vec2 vCapData;
      varying vec2 vLegendUv;
      varying float vCapPress;
      varying vec3 vKbPos;
      varying vec3 vKbAcross;
      varying float vKbDish;
      uniform sampler2D uLegends;
      uniform vec3 uInk;
      uniform vec3 uInkLight;
      uniform vec2 uKbInkEdge;
      float kbGrainValue;
      ${GRAIN_GLSL}
      `,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      // After the per-key colour is applied, so the ink is not tinted by the cap it sits on.
      'color_fragment',
      /* glsl */ `
      // A key that is down sits in the shade of the keys round it: it darkens as it goes, which is
      // what lets a 3.9 mm press be seen from across the room (owner's round after M4, item 5).
      diffuseColor.rgb *= 1.0 - ${PRESS_SHADE.toFixed(2)} * vCapPress;
      // Seen small, a legend's thin strokes average out to grey. Steepening the edge keeps them dark.
      float kbInk = smoothstep(0.2, 0.66, texture2D(uLegends, vLegendUv).r) * smoothstep(0.6, 0.98, vCapData.x);
      // Dark ink on a light cap, light ink on a dark one, decided from the cap's own colour, so
      // any colourway gets the right ink.
      float kbLightness = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(uInkLight, uInk, smoothstep(uKbInkEdge.x, uKbInkEdge.y, kbLightness)), kbInk);
      `,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'normal_fragment_maps',
      // Fine and shallow: PBT is matte with a broad soft shine, not sandy (M1 review, finding 4).
      `normal = normalize(normal - vKbAcross * vKbDish * 0.34 * smoothstep(0.6, 0.98, vCapData.x));
      normal = kbGrain(normal, vKbPos, 9.0, 0.45, kbGrainValue);`,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'roughnessmap_fragment',
      `roughnessFactor = clamp(roughnessFactor + (kbNoise(vKbPos * 0.9) - 0.5) * 0.06, 0.05, 1.0);`,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'aomap_fragment',
      `float kbAo = vCapData.y; ${APPLY_OCCLUSION_GLSL}`,
    );
    addFill(shader, true);
  };
  material.customProgramCacheKey = () => (look === 'soft' ? 'kb-cap-soft' : 'kb-cap');
  return material;
}

export interface FoamOptions {
  colour: number;
  /** Cells per millimetre: 0.7 is a coarse open foam, 2 a fine closed one. */
  cells: number;
  /** How deep the cells look. */
  depth: number;
  name: string;
}

/** Foam: no shine at all, and a grain of cells that breaks up the light. */
export function createFoamMaterial({ colour, cells, depth, name }: FoamOptions): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: colour, metalness: 0, roughness: 1 });
  material.name = name;
  // Held where the review stage can reach them (see SURFACE above).
  const grain = { cells: { value: cells }, depth: { value: depth } };
  material.userData.grain = grain;
  material.onBeforeCompile = (shader: EditableShader) => {
    shader.uniforms.uKbCells = grain.cells;
    shader.uniforms.uKbDepth = grain.depth;
    shader.uniforms.uKbFoamTone = SURFACE.foamTone;
    shader.vertexShader = declare(shader.vertexShader, 'varying vec3 vKbPos;');
    shader.vertexShader = after(shader.vertexShader, 'begin_vertex', 'vKbPos = position;');
    shader.fragmentShader = declare(
      shader.fragmentShader,
      `varying vec3 vKbPos; uniform float uKbCells; uniform float uKbDepth; uniform float uKbFoamTone; float kbGrainValue; ${GRAIN_GLSL}`,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'normal_fragment_maps',
      // Coarse enough to still be seen at screen size, where a finer grain averaged out to a flat
      // slab that read as glass (M3 review, finding 8).
      `normal = kbGrain(normal, vKbPos, uKbCells, uKbDepth, kbGrainValue);
      diffuseColor.rgb *= 1.0 + (kbGrainValue - 0.5) * uKbFoamTone * uKbDepth;`,
    );
    addFill(shader);
  };
  // Colour, cell size and depth are uniforms, so the three foams share one program.
  material.customProgramCacheKey = () => 'kb-foam';
  return material;
}
