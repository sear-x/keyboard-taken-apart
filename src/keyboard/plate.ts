import { createPartMetal, merge } from './blocks';
import { plateScrews } from './hardware';
import { CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace, InstancedMesh, Matrix4 } from 'three';
import { addFill } from '../opening/fill';
import { frontNotches, keyHoles, mountNotches } from './cutouts';
import { PLATE } from './dimensions';
import { capBaseWidth } from './keycap-geometry';
import { KEYS } from './layout';
import { after, declare, GRAIN_GLSL, type EditableShader } from './shader-chunks';
import { createSheetGeometry, notchedOutline, roundHole } from './sheet';

/**
 * Baked darkening on the plate (DECISIONS.md D-023): little light reaches the metal under a
 * keycap, more reaches the gaps between caps. Drawn once from the layout.
 *
 * The gaps are dim, not black: a real plate at the bottom of the well still picks up light bounced
 * between the pale cap walls (M1 review, finding 1).
 */
function createPlateOcclusion(hx: number, hz: number): CanvasTexture {
  const scale = 4; // pixels per millimetre
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(hx * 2 * scale);
  canvas.height = Math.ceil(hz * 2 * scale);
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(165,165,165)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Soft shadow of every cap. Drawn off-canvas with a blurred shadow so only the blur lands.
  const far = canvas.width * 2;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 1.6 * scale;
  ctx.shadowOffsetX = far;
  ctx.fillStyle = '#000';
  for (const key of KEYS) {
    const w = capBaseWidth(key.w) - 0.6;
    const d = capBaseWidth(1) - 0.6;
    ctx.fillRect((key.cx + hx - w / 2) * scale - far, (key.cz + hz - d / 2) * scale, w * scale, d * scale);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export interface Plate {
  mesh: Mesh;
  /**
   * How much of the keycaps' baked shade is on the plate: 1 with the caps in place, 0 once they
   * have been lifted clear and the plate is in open light.
   */
  shade: { value: number };
}

/** How bright the bare plate is in open light, as a share of its own colour. */
const OPEN_LIGHT = 0.78;

/**
 * The plate: a 1.5 mm sheet of bead-blasted, anodised aluminium, cut as the real one is
 * (cutouts.ts): a square for every switch, wide slots round the stabilisers, six slots in its
 * edges for the mounting screws, and small round holes for the screws that join it to the circuit
 * board. Its top surface is y = 0 of the plate's frame.
 */
export function createPlate(): Plate {
  const hx = PLATE.halfWidth;
  const hz = PLATE.halfDepth;
  const shade = { value: 1 };

  const material = new MeshStandardMaterial({
    color: 0xd3bd8c,
    metalness: 1,
    // Blasted and anodised: a soft, wide highlight broken by a fine grain. Smooth enough to carry
    // a moving highlight; at 0.5 it was an even matte grey and read as card (M3 review, finding 8).
    roughness: 0.34,
    map: createPlateOcclusion(hx, hz),
  });
  material.onBeforeCompile = (shader: EditableShader) => {
    shader.uniforms.uKbShade = shade;
    shader.vertexShader = declare(shader.vertexShader, 'varying vec3 vKbPos;');
    shader.vertexShader = after(shader.vertexShader, 'begin_vertex', 'vKbPos = position;');
    shader.fragmentShader = declare(
      shader.fragmentShader,
      `uniform float uKbShade; varying vec3 vKbPos; float kbGrainValue; ${GRAIN_GLSL}`,
    );
    shader.fragmentShader = after(
      shader.fragmentShader,
      'normal_fragment_maps',
      `normal = kbGrain(normal, vKbPos, 4.0, 0.55, kbGrainValue);
      diffuseColor.rgb *= 1.0 + (kbGrainValue - 0.5) * 0.14;`,
    );
    // The picture is shade, not colour: it fades out as the caps that cast it are lifted away.
    const include = '#include <map_fragment>';
    if (!shader.fragmentShader.includes(include)) throw new Error(`Shader anchor missing: ${include}`);
    shader.fragmentShader = shader.fragmentShader.replace(
      include,
      `diffuseColor.rgb *= mix(vec3(${OPEN_LIGHT.toFixed(2)}), texture2D(map, vMapUv).rgb, uKbShade);`,
    );
    addFill(shader);
  };
  material.customProgramCacheKey = () => 'kb-plate';

  const mount = mountNotches();
  const outline = notchedOutline({
    hx,
    hz,
    cornerRadius: PLATE.cornerRadius,
    back: mount.back,
    front: [...frontNotches(PLATE.cutout, hz), ...mount.front],
  });
  const holes = [
    ...keyHoles(PLATE.cutout),
    ...PLATE.standoffs.map(([x, z]) => roundHole(x, z, PLATE.standoffHole)),
    ...PLATE.posts.map(([x, z, radius]) => roundHole(x, z, radius)),
  ];
  const geometry = createSheetGeometry(outline, holes, PLATE.thickness, hx, hz);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'plate';
  // The heads of the four screws into the standoffs travel with the plate.
  // (Drawn the way the switches' metal is, as an instanced mesh of one, so it needs no shader of its own at start-up.)
  const screws = new InstancedMesh(merge(plateScrews()), createPartMetal('plate screws', 0.35), 1);
  screws.setMatrixAt(0, new Matrix4());
  screws.name = 'plate screws';
  mesh.add(screws);
  return { mesh, shade };
}
