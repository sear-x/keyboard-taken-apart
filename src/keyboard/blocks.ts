import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CurvePath,
  CylinderGeometry,
  LineCurve3,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addFill } from '../opening/fill';

/**
 * Small parts built from plain boxes and cylinders, each painted one colour, then merged so that
 * many of them draw as one. Millimetres, in the plate's frame.
 */

export function paint(geometry: BufferGeometry, colour: number): BufferGeometry {
  const count = geometry.attributes.position.count;
  const { r, g, b } = new Color(colour);
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colours.set([r, g, b], i * 3);
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  return geometry;
}

/** A box with its base at height `y`, centred on (x, z). */
export function block(width: number, height: number, depth: number, x: number, y: number, z: number, colour: number): BufferGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  geometry.translate(x, y + height / 2, z);
  return paint(geometry, colour);
}

/** A box whose top is smaller than its base, as a moulded part's is. Base at height `y`. */
export function taper(
  base: number,
  top: number,
  height: number,
  x: number,
  y: number,
  z: number,
  colour: number,
): BufferGeometry {
  // A four-sided cylinder is a square frustum once turned 45 degrees; its radius is to a corner.
  const geometry = new CylinderGeometry(top / Math.SQRT2, base / Math.SQRT2, height, 4, 1).toNonIndexed();
  geometry.rotateY(Math.PI / 4);
  geometry.computeVertexNormals();
  geometry.translate(x, y + height / 2, z);
  return paint(geometry, colour);
}

/**
 * A box whose top is a different size from its base, both centred on (x, z): a moulded part with
 * draft on its sides, or the bevelled end of one. Base at height `y`.
 */
export function frustum(
  base: readonly [width: number, depth: number],
  top: readonly [width: number, depth: number],
  height: number,
  x: number,
  y: number,
  z: number,
  colour: number,
): BufferGeometry {
  const geometry = new BoxGeometry(1, height, 1).toNonIndexed();
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const [width, depth] = position.getY(i) > 0 ? top : base;
    position.setX(i, position.getX(i) * width);
    position.setZ(i, position.getZ(i) * depth);
  }
  geometry.computeVertexNormals();
  geometry.translate(x, y + height / 2, z);
  return paint(geometry, colour);
}

/**
 * A round wire bent through the given points, each corner turned on a small radius as a wire
 * bender leaves it. The ends are left open: they are always inside another part.
 */
export function wire(points: ReadonlyArray<readonly [number, number, number]>, radius: number, bend: number, colour: number): BufferGeometry {
  const corners = points.map(([x, y, z]) => new Vector3(x, y, z));
  const path = new CurvePath<Vector3>();
  let from = corners[0];
  for (let i = 1; i < corners.length - 1; i += 1) {
    const corner = corners[i];
    const before = corner.clone().add(corners[i - 1].clone().sub(corner).setLength(bend));
    const after = corner.clone().add(corners[i + 1].clone().sub(corner).setLength(bend));
    path.add(new LineCurve3(from, before));
    path.add(new QuadraticBezierCurve3(before, corner, after));
    from = after;
  }
  path.add(new LineCurve3(from, corners[corners.length - 1]));
  const geometry = new TubeGeometry(path, Math.max(24, Math.round(path.getLength() * 1.2)), radius, 10, false);
  return paint(geometry, colour);
}

/**
 * The four sloping sides of `taper` without its top and bottom: a housing whose top is open.
 */
export function taperWalls(base: number, top: number, height: number, x: number, y: number, z: number, colour: number): BufferGeometry {
  const geometry = new CylinderGeometry(top / Math.SQRT2, base / Math.SQRT2, height, 4, 1, true).toNonIndexed();
  geometry.rotateY(Math.PI / 4);
  geometry.computeVertexNormals();
  geometry.translate(x, y + height / 2, z);
  return paint(geometry, colour);
}

/**
 * The inside of a box, open at the top: four walls and a floor that face inward. What you see
 * when you look down into a hollow. Floor at height `y`.
 */
export function well(width: number, height: number, depth: number, x: number, y: number, z: number, colour: number): BufferGeometry {
  const geometry = new BoxGeometry(width, height, depth).toNonIndexed();
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const kept: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    // Leave out the top face; turn every other triangle to face inward.
    if (normal.getY(i) > 0.5) continue;
    for (const corner of [i, i + 2, i + 1]) {
      kept.push(position.getX(corner), position.getY(corner), position.getZ(corner));
      normals.push(-normal.getX(corner), -normal.getY(corner), -normal.getZ(corner));
    }
  }
  geometry.dispose();
  const inside = new BufferGeometry();
  inside.setAttribute('position', new BufferAttribute(new Float32Array(kept), 3));
  inside.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  inside.setAttribute('uv', new BufferAttribute(new Float32Array((kept.length / 3) * 2), 2));
  inside.translate(x, y + height / 2, z);
  return paint(inside, colour);
}

/** An upright cylinder with its base at height `y`. */
export function post(radius: number, height: number, x: number, y: number, z: number, colour: number, sides = 12): BufferGeometry {
  const geometry = new CylinderGeometry(radius, radius, height, sides).toNonIndexed();
  geometry.translate(x, y + height / 2, z);
  return paint(geometry, colour);
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  // Boxes come indexed and the rest do not; merging needs them alike.
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(plain);
  for (const part of new Set([...parts, ...plain])) part.dispose();
  return merged;
}

/** Matte or satin plastic that takes each part's painted colour. */
export function createPartPlastic(name: string, roughness: number, clear = 0): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0, roughness });
  material.name = name;
  if (clear > 0) {
    // See-through plastic: what is inside shows, and it does not hide what is drawn after it.
    material.transparent = true;
    material.opacity = 1 - clear;
    material.depthWrite = false;
  }
  material.onBeforeCompile = (shader) => addFill(shader);
  // The same program as the metal parts: they differ only in numbers (D-138).
  material.customProgramCacheKey = () => 'kb-part';
  return material;
}

/** Bare metal that takes each part's painted colour: steel, brass, gold plating. */
export function createPartMetal(name: string, roughness: number): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 1, roughness });
  material.name = name;
  material.onBeforeCompile = (shader) => addFill(shader);
  material.customProgramCacheKey = () => 'kb-part';
  return material;
}

export const PART_COLOURS = {
  blackPlastic: 0x1d1e21,
  steel: 0xb9bcc0,
  brass: 0xc9a660,
  gold: 0xc8a55a,
  cream: 0xd9d3c2,
} as const;
