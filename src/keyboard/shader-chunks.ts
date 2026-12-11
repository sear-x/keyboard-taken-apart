/**
 * Small pieces of shader code shared by the keyboard's materials, and a helper to splice them into
 * three.js's built-in physically based shader. Splicing keeps all of three's lighting and adds only
 * what the keyboard needs: surface grain, baked occlusion and legends.
 */

/** The shader object three.js hands to `material.onBeforeCompile`. */
export interface EditableShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, { value: unknown }>;
}

/** Insert `code` right after an `#include <name>` line. Throws if three.js no longer has that line. */
export function after(source: string, include: string, code: string): string {
  const anchor = `#include <${include}>`;
  if (!source.includes(anchor)) throw new Error(`Shader anchor missing: ${anchor}`);
  return source.replace(anchor, `${anchor}\n${code}`);
}

/** Insert declarations at the top of a shader, after three's own `#include <common>`. */
export function declare(source: string, code: string): string {
  return after(source, 'common', code);
}

/**
 * Fine surface grain worked out from position, so it needs no texture coordinates and has no seams.
 * It fades out when one pixel covers more than one grain, which would otherwise sparkle.
 */
export const GRAIN_GLSL = /* glsl */ `
float kbHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float kbNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(kbHash(i), kbHash(i + vec3(1, 0, 0)), f.x), mix(kbHash(i + vec3(0, 1, 0)), kbHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(kbHash(i + vec3(0, 0, 1)), kbHash(i + vec3(1, 0, 1)), f.x), mix(kbHash(i + vec3(0, 1, 1)), kbHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
/** Returns the bent normal; writes the grain value (0..1, 0.5 when faded out) to \`value\`. */
vec3 kbGrain(vec3 n, vec3 p, float cellsPerMm, float strength, out float value) {
  vec3 q = p * cellsPerMm;
  float fade = clamp(1.3 - length(fwidth(q)) * 0.9, 0.0, 1.0);
  if (fade <= 0.0) { value = 0.5; return n; }
  float v = kbNoise(q);
  const float e = 0.35;
  vec3 g = vec3(kbNoise(q + vec3(e, 0, 0)), kbNoise(q + vec3(0, e, 0)), kbNoise(q + vec3(0, 0, e))) - v;
  g -= n * dot(g, n);
  value = mix(0.5, v, fade);
  return normalize(n - g * strength * fade);
}
`;

/** Dims light that would have had to pass a neighbouring part to arrive. */
export const APPLY_OCCLUSION_GLSL = /* glsl */ `
  reflectedLight.indirectDiffuse *= kbAo;
  reflectedLight.indirectSpecular *= kbAo;
  reflectedLight.directDiffuse *= mix(1.0, kbAo, 0.7);
  reflectedLight.directSpecular *= kbAo;
`;
