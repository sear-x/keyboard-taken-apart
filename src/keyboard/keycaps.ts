import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, type Material } from 'three';
import { STACK } from './dimensions';
import { createKeycapGeometry } from './keycap-geometry';
import { KEYS } from './layout';

/**
 * What moves a keycap up or down. Each has its own owner and they add up: the press (typing/),
 * a switch pulled out of the board (swap/), the pointer resting on the key, and a change of
 * colourway passing through (colour/).
 */
export const enum CapMove {
  /** Millimetres down. */
  Travel,
  /** Millimetres up, with its switch. */
  Pull,
  /** Millimetres up. */
  Hover,
  /** Millimetres up (negative: down). */
  Wave,
  /** Millimetres up (negative: down): a row's own share of the pull-apart (apart/layers.ts). */
  Row,
}

const MOVES = 5;

export interface Keycaps {
  group: Group;
  /** Set one of key `index`'s movements, in millimetres. */
  move(index: number, what: CapMove, millimetres: number): void;
  /** How far down its travel the key is drawn as being, 0..1: it darkens with it. */
  setShade(index: number, amount: number): void;
  /**
   * Take key `index` off its upright place: tipped about its width by `tip` and turned by `turn`
   * (radians), and moved `dx`, `dy`, `dz` millimetres. All zero puts it back (v4/pull.ts).
   */
  pose(index: number, tip: number, turn: number, dx: number, dy: number, dz: number): void;
  /** The key's colour, linear 0..1. */
  setColour(index: number, r: number, g: number, b: number): void;
  /** Upload any changes made since the last call. Returns true if a key moved. */
  commit(): boolean;
}

interface Slot {
  mesh: InstancedMesh;
  instance: number;
}

/**
 * All keycaps, drawn as one instanced mesh per distinct shape (row profile and width).
 * `legendCells` holds each key's rectangle in the legend atlas; `colours` each group's colour.
 */
export function createKeycaps(
  material: Material,
  legendCells: Float32Array,
  colours: { alpha: number; mod: number; accent: number },
): Keycaps {
  const group = new Group();
  group.name = 'keycaps';

  const byShape = new Map<string, number[]>();
  for (const key of KEYS) {
    const profile = Math.min(key.row, 3);
    const id = `${profile}:${key.w}:${key.code === 'Space' ? 1 : 0}`;
    const list = byShape.get(id) ?? [];
    list.push(key.index);
    byShape.set(id, list);
  }

  const slots: Slot[] = [];
  const moved = new Set<InstancedMesh>();
  const shaded = new Set<InstancedMesh>();
  const coloured = new Set<InstancedMesh>();
  const offsets = new Float32Array(KEYS.length * MOVES);
  const matrix = new Matrix4();
  const turned = new Matrix4();
  const colour = new Color();
  /** Keys taken off their upright place: tip, turn, dx, dy, dz. Empty on a page that never does. */
  const poses = new Map<number, [number, number, number, number, number]>();
  const place = (index: number): void => {
    const slot = slots[index];
    const key = KEYS[index];
    const o = index * MOVES;
    const y = STACK.capBottom - offsets[o] + offsets[o + 1] + offsets[o + 2] + offsets[o + 3] + offsets[o + 4];
    const pose = poses.get(index);
    if (pose) {
      matrix.makeRotationY(pose[1]).multiply(turned.makeRotationX(pose[0]));
      matrix.setPosition(key.cx + pose[2], y + pose[3], key.cz + pose[4]);
    } else {
      matrix.makeTranslation(key.cx, y, key.cz);
    }
    slot.mesh.setMatrixAt(slot.instance, matrix);
    moved.add(slot.mesh);
  };

  for (const [id, indices] of byShape) {
    const [profile, width, convex] = id.split(':').map(Number);
    const geometry = createKeycapGeometry({ profile, widthUnits: width, convex: convex === 1 });
    const cells = new Float32Array(indices.length * 4);
    const mesh = new InstancedMesh(geometry, material, indices.length);
    mesh.name = `caps ${id}`;

    indices.forEach((keyIndex, instance) => {
      const key = KEYS[keyIndex];
      mesh.setMatrixAt(instance, matrix.makeTranslation(key.cx, STACK.capBottom, key.cz));
      mesh.setColorAt(instance, colour.set(colours[key.group]));
      cells.set(legendCells.subarray(keyIndex * 4, keyIndex * 4 + 4), instance * 4);
      slots[keyIndex] = { mesh, instance };
    });

    geometry.setAttribute('legendCell', new InstancedBufferAttribute(cells, 4));
    geometry.setAttribute('capPress', new InstancedBufferAttribute(new Float32Array(indices.length), 1));
    // Keys move only a few millimetres on the board; one generous bound saves recomputing it on
    // every press, and covers a key lifted out with its switch.
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 70;
    group.add(mesh);
  }

  return {
    group,
    move(index, what, millimetres) {
      const at = index * MOVES + what;
      if (offsets[at] === millimetres) return;
      offsets[at] = millimetres;
      place(index);
    },
    pose(index, tip, turn, dx, dy, dz) {
      if (tip === 0 && turn === 0 && dx === 0 && dy === 0 && dz === 0) {
        if (!poses.delete(index)) return;
      } else {
        poses.set(index, [tip, turn, dx, dy, dz]);
      }
      place(index);
    },
    setShade(index, amount) {
      const slot = slots[index];
      const attribute = slot.mesh.geometry.getAttribute('capPress') as InstancedBufferAttribute;
      if (attribute.array[slot.instance] === amount) return;
      attribute.array[slot.instance] = amount;
      shaded.add(slot.mesh);
    },
    setColour(index, r, g, b) {
      const slot = slots[index];
      slot.mesh.instanceColor!.setXYZ(slot.instance, r, g, b);
      coloured.add(slot.mesh);
    },
    commit() {
      for (const mesh of shaded) (mesh.geometry.getAttribute('capPress') as InstancedBufferAttribute).needsUpdate = true;
      for (const mesh of coloured) mesh.instanceColor!.needsUpdate = true;
      shaded.clear();
      coloured.clear();
      if (moved.size === 0) return false;
      for (const mesh of moved) mesh.instanceMatrix.needsUpdate = true;
      moved.clear();
      return true;
    },
  };
}
