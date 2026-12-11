import { after, declare, type EditableShader } from '../keyboard/shader-chunks';
import { CASE_HALF } from '../keyboard/shape';

/**
 * The fill: how the solid board arrives in the opening. Every material of the board multiplies its
 * final colour and opacity by a value that is 1 behind a front crossing the board left to right
 * and 0 ahead of it. The canvas is transparent over the page, so "not yet filled" is simply the
 * page showing through; there is no extra pass and nothing to sort.
 *
 * When the opening is over the value is 1 everywhere and the materials draw exactly as before.
 */
export const FILL_UNIFORM = {
  /** Front, soft-edge width (both as a fraction of the board's width), and half the board's width in mm. */
  value: new Float32Array([2, 0.3, CASE_HALF.width]),
};

export function setFill(front: number, band: number): void {
  FILL_UNIFORM.value[0] = front;
  FILL_UNIFORM.value[1] = band;
}

/**
 * The front does not cross as one straight wipe: each row of keys is a little behind the row
 * behind it, so the keys land a few hundredths of a second apart, back row first (owner's round
 * after M4, item 3). This is how far the front row trails the back row, as a fraction of the
 * board's width.
 */
export const ROW_STAGGER = 0.16;
/** A keycap arrives whole, not as a soft edge crossing it: its own edge is this share of the band. */
const KEY_BAND = 0.3;
/** A keycap lands from this many millimetres above its place as it arrives. */
const KEY_DROP = 3.5;

const HALF_DEPTH = CASE_HALF.depth.toFixed(2);
const ROW = ROW_STAGGER.toFixed(2);

/** Where a point is along the fill, from its world position: 0 fills first. */
export const FILL_ALONG_GLSL = (world: string): string =>
  `((${world}.x + uKbFill.z) / (2.0 * uKbFill.z) + ${ROW} * (${world}.z + ${HALF_DEPTH}) / (2.0 * ${HALF_DEPTH}))`;

const VERTEX_DECLARE = /* glsl */ `varying float vKbFillU; varying float vKbFillK; uniform vec3 uKbFill;`;
const VERTEX_BODY = /* glsl */ `
  vec4 kbFillPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    kbFillPosition = instanceMatrix * kbFillPosition;
  #endif
  vec3 kbFillWorld = (modelMatrix * kbFillPosition).xyz;
  vKbFillU = ${FILL_ALONG_GLSL('kbFillWorld')};
  vKbFillK = 1.0;
`;
/** Keycaps: the whole key takes the value at its own centre, and drops into place as it arrives. */
const VERTEX_BODY_PER_KEY = /* glsl */ `
  vec3 kbFillWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vKbFillU = ${FILL_ALONG_GLSL('kbFillWorld')};
  vKbFillK = ${KEY_BAND.toFixed(2)};
  // (A band wider than the board is the plain fade used with "reduce motion": nothing drops.)
  float kbArrived = smoothstep(0.0, 1.0, (uKbFill.x - vKbFillU) / (uKbFill.y * vKbFillK));
  transformed.y += (1.0 - kbArrived) * (1.0 - kbArrived) * ${KEY_DROP.toFixed(1)} * step(uKbFill.y, 10.0);
`;
const FRAGMENT_DECLARE = /* glsl */ `varying float vKbFillU; varying float vKbFillK; uniform vec3 uKbFill;`;
/** The amount filled at this point, 0..1. */
export const FILL_AMOUNT_GLSL = /* glsl */ `smoothstep(0.0, 1.0, (uKbFill.x - vKbFillU) / (uKbFill.y * vKbFillK))`;

/**
 * The shadow under the board fills this far behind the board itself (as a fraction of the board's
 * width). Seen from the three-quarter view, the near parts of the board sit further right on
 * screen than the far parts at the same place along it, so a shadow filling in step with the board
 * ran ahead of the keycaps as a dark wedge (M2 review, finding 8).
 */
export const SHADOW_LAG = 0.2;
export const FILL_SHADOW_GLSL = /* glsl */ `smoothstep(0.0, 1.0, (uKbFill.x - ${SHADOW_LAG.toFixed(2)} - vKbFillU) / uKbFill.y)`;

/** Add the fill to one of three.js's built-in materials. Call from `onBeforeCompile`. */
export function addFill(shader: EditableShader, perKey = false): void {
  shader.uniforms.uKbFill = FILL_UNIFORM;
  shader.vertexShader = declare(shader.vertexShader, VERTEX_DECLARE);
  shader.vertexShader = after(shader.vertexShader, 'begin_vertex', perKey ? VERTEX_BODY_PER_KEY : VERTEX_BODY);
  shader.fragmentShader = declare(shader.fragmentShader, FRAGMENT_DECLARE);
  // The last step of the shader: after lighting, tone mapping and colour conversion.
  shader.fragmentShader = after(shader.fragmentShader, 'dithering_fragment', `gl_FragColor *= ${FILL_AMOUNT_GLSL};`);
}
