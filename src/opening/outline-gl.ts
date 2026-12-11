import { CASE_HALF } from '../keyboard/shape';
import type { SolvedView } from '../scene/view';
import { ROW_STAGGER } from './fill';
import { createOutlineGeometry, STROKE_FLOATS, STROKE_LAYOUT } from './outline-geometry';

/**
 * Draws the opening's line drawing with plain WebGL, no 3D library. This is what lets the first
 * frame appear before three.js has downloaded (DECISIONS.md D-030).
 *
 * The same function draws the lines before and after three.js takes over the canvas, so the
 * drawing does not shift by a pixel at the handover. It leaves the graphics state as it found a
 * fresh context, which is what three.js expects when it starts.
 *
 * Nothing is animated in script: the pen position, the fill front and the camera are sent to the
 * shader as a handful of numbers each frame.
 */
export interface OutlineFrame {
  view: SolvedView;
  /** Canvas size in device pixels. */
  width: number;
  height: number;
  pixelRatio: number;
  /** Pen position, 0..1. */
  pen: number;
  /** Overall line opacity, 0..1. */
  opacity: number;
  /** The fill's front and the width of its soft edge, both as a fraction of the board's width. */
  fillFront: number;
  fillBand: number;
}

export interface Outline {
  /** Draw over whatever is in the canvas. Clears depth first; clears colour too when `clearColour`. */
  draw(frame: OutlineFrame, clearColour: boolean): void;
  /** The context came back after being lost: everything on the graphics card must be made again. */
  restore(): void;
  dispose(): void;
}

/** Width of the lighter lines in CSS pixels. The outer outline is drawn heavier (outline-geometry.ts). */
const LINE_WIDTH = 1;
/** Lines are nudged this many millimetres toward the camera so they are not hidden by their own solid. */
const DEPTH_NUDGE = 0.7;

const BLOCKER_VERTEX = /* glsl */ `#version 300 es
in vec3 aPosition;
uniform mat4 uViewProjection;
void main() {
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
}`;

const BLOCKER_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
out vec4 colour;
void main() {
  colour = vec4(0.0);
}`;

const STROKE_VERTEX = /* glsl */ `#version 300 es
in vec2 aCorner;   // x: 0 at the stroke's start, 1 at its end. y: -1 or 1 across it.
in vec3 aFrom;
in vec3 aTo;
in vec2 aWindow;   // when the pen starts and finishes this stroke
in float aWeight;  // line width, as a multiple of the base width
in vec3 aFaceA;    // for an outline of a rounded wall: the directions its two neighbouring
in vec3 aFaceB;    // faces point in. Both zero for an ordinary edge.
uniform mat4 uViewProjection;
uniform vec2 uViewport;
uniform float uPen;
uniform float uHalfWidth;
uniform float uNudge;
uniform vec3 uFill; // front, band, half the board's width in millimetres
uniform vec3 uEye;  // where the camera stands
uniform vec2 uRow;  // how far the front row trails the back row, and half the board's depth
out float vAcross;
out float vHalf;
out float vFade;
void main() {
  float drawn = clamp((uPen - aWindow.x) / max(aWindow.y - aWindow.x, 1e-5), 0.0, 1.0);
  // A rounded wall shows a line only where it turns away from the viewer: one neighbouring face
  // toward the camera, the other away.
  vec3 toEye = uEye - aFrom;
  bool hidden = dot(aFaceA, aFaceA) > 0.0 && dot(aFaceA, toEye) * dot(aFaceB, toEye) > 0.0;
  if (drawn <= 0.0 || hidden) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 tip = mix(aFrom, aTo, drawn);
  vec4 a = uViewProjection * vec4(aFrom, 1.0);
  vec4 b = uViewProjection * vec4(tip, 1.0);
  vec2 sa = a.xy / a.w * uViewport * 0.5;
  vec2 sb = b.xy / b.w * uViewport * 0.5;
  vec2 along = sb - sa;
  float len = length(along);
  along = len > 1e-4 ? along / len : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);

  vec4 p = mix(a, b, aCorner.x);
  // One extra pixel each side for a soft edge, and half a width past each end so corners join.
  float halfWidth = uHalfWidth * aWeight;
  float reach = halfWidth + 1.0;
  vec2 offset = across * aCorner.y * reach + along * (aCorner.x * 2.0 - 1.0) * halfWidth;
  p.xy += offset * 2.0 / uViewport * p.w;
  p.z -= uNudge / p.w;
  gl_Position = p;
  vAcross = aCorner.y * reach;
  vHalf = halfWidth;

  // Lines go as the solid arrives: each fades exactly as much as the board behind it has filled.
  vec3 here = mix(aFrom, tip, aCorner.x);
  float u = (here.x + uFill.z) / (2.0 * uFill.z) + uRow.x * (here.z + uRow.y) / (2.0 * uRow.y);
  vFade = 1.0 - smoothstep(0.0, 1.0, (uFill.x - u) / uFill.y);
}`;

const STROKE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in float vAcross;
in float vHalf;
in float vFade;
uniform vec4 uInk; // straight colour and overall opacity
out vec4 colour;
void main() {
  float coverage = clamp(vHalf + 0.5 - abs(vAcross), 0.0, 1.0);
  float alpha = coverage * vFade * uInk.a;
  colour = vec4(uInk.rgb * alpha, alpha);
}`;

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`Outline shader failed: ${gl.getProgramInfoLog(program) ?? ''}`);
  }
  return program;
}

/** `ink` is the page's text colour as 0..1 sRGB. `boardHalfWidth` is in millimetres. */
export function createOutline(gl: WebGL2RenderingContext, ink: [number, number, number], boardHalfWidth: number): Outline {
  const geometry = createOutlineGeometry();

  interface Built {
    blockerProgram: WebGLProgram;
    strokeProgram: WebGLProgram;
    blockerArray: WebGLVertexArrayObject;
    strokeArray: WebGLVertexArrayObject;
    buffers: WebGLBuffer[];
    blockerMatrix: WebGLUniformLocation | null;
    uniform: Record<string, WebGLUniformLocation | null>;
  }
  let built: Built | null = null;

  const build = (): Built => {
    const blockerProgram = compile(gl, BLOCKER_VERTEX, BLOCKER_FRAGMENT);
    const strokeProgram = compile(gl, STROKE_VERTEX, STROKE_FRAGMENT);
    const buffers: WebGLBuffer[] = [];
    const buffer = (data: Float32Array) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      buffers.push(b);
      return b;
    };

    const blockerArray = gl.createVertexArray()!;
    gl.bindVertexArray(blockerArray);
    buffer(geometry.blockers);
    const aPosition = gl.getAttribLocation(blockerProgram, 'aPosition');
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

    const strokeArray = gl.createVertexArray()!;
    gl.bindVertexArray(strokeArray);
    // One small strip, repeated for every stroke.
    buffer(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]));
    const aCorner = gl.getAttribLocation(strokeProgram, 'aCorner');
    gl.enableVertexAttribArray(aCorner);
    gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0);

    buffer(geometry.strokes);
    const stride = STROKE_FLOATS * 4;
    const perStroke = (name: string, size: number, offset: number) => {
      const location = gl.getAttribLocation(strokeProgram, name);
      if (location < 0) return;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    };
    perStroke('aFrom', 3, STROKE_LAYOUT.from);
    perStroke('aTo', 3, STROKE_LAYOUT.to);
    perStroke('aWindow', 2, STROKE_LAYOUT.window);
    perStroke('aWeight', 1, STROKE_LAYOUT.weight);
    perStroke('aFaceA', 3, STROKE_LAYOUT.faceA);
    perStroke('aFaceB', 3, STROKE_LAYOUT.faceB);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const uniform: Built['uniform'] = {};
    for (const name of ['uViewProjection', 'uViewport', 'uPen', 'uHalfWidth', 'uNudge', 'uFill', 'uInk', 'uEye', 'uRow']) {
      uniform[name] = gl.getUniformLocation(strokeProgram, name);
    }
    return {
      blockerProgram,
      strokeProgram,
      blockerArray,
      strokeArray,
      buffers,
      blockerMatrix: gl.getUniformLocation(blockerProgram, 'uViewProjection'),
      uniform,
    };
  };

  return {
    draw(frame, clearColour) {
      if (gl.isContextLost()) return;
      built ??= build();
      const b = built;

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, frame.width, frame.height);
      gl.disable(gl.SCISSOR_TEST);
      gl.depthMask(true);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.clear(clearColour ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.DEPTH_BUFFER_BIT);

      if (frame.opacity > 0) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.disable(gl.CULL_FACE);

        // The solids: written to depth only, so they hide lines without showing themselves.
        gl.colorMask(false, false, false, false);
        gl.useProgram(b.blockerProgram);
        gl.uniformMatrix4fv(b.blockerMatrix, false, frame.view.viewProjection);
        gl.bindVertexArray(b.blockerArray);
        gl.drawArrays(gl.TRIANGLES, 0, geometry.blockers.length / 3);

        // The strokes.
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(b.strokeProgram);
        gl.uniformMatrix4fv(b.uniform.uViewProjection, false, frame.view.viewProjection);
        gl.uniform2f(b.uniform.uViewport, frame.width, frame.height);
        gl.uniform1f(b.uniform.uPen, frame.pen);
        gl.uniform1f(b.uniform.uHalfWidth, (LINE_WIDTH * frame.pixelRatio) / 2);
        gl.uniform1f(b.uniform.uNudge, DEPTH_NUDGE * frame.view.depthScale);
        gl.uniform3f(b.uniform.uFill, frame.fillFront, frame.fillBand, boardHalfWidth);
        gl.uniform2f(b.uniform.uRow, ROW_STAGGER, CASE_HALF.depth);
        gl.uniform3f(b.uniform.uEye, frame.view.position[0], frame.view.position[1], frame.view.position[2]);
        gl.uniform4f(b.uniform.uInk, ink[0], ink[1], ink[2], frame.opacity);
        gl.bindVertexArray(b.strokeArray);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, geometry.strokeCount);
      }

      // Back to how a fresh context stands.
      gl.bindVertexArray(null);
      gl.useProgram(null);
      gl.disable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ZERO);
      gl.disable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
    },
    restore() {
      built = null;
    },
    dispose() {
      if (!built || gl.isContextLost()) return;
      gl.deleteProgram(built.blockerProgram);
      gl.deleteProgram(built.strokeProgram);
      gl.deleteVertexArray(built.blockerArray);
      gl.deleteVertexArray(built.strokeArray);
      for (const buffer of built.buffers) gl.deleteBuffer(buffer);
      built = null;
    },
  };
}
