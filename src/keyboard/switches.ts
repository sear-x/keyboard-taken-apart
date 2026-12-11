import { Group, InstancedMesh, Matrix4, type BufferGeometry, type Material } from 'three';
import { createPartMetal, createPartPlastic } from './blocks';
import { SWITCH } from './dimensions';
import { KEYS } from './layout';
import { SWITCH_LOOKS, type SwitchLookName } from './switch-looks';
import { bottomHousingShape, contactsShape, SPRING_BASE, SPRING_REST, springShape, stemShape, topHousingShape } from './switch-parts';

/**
 * Every switch on the board. Each of a switch's parts is drawn as one instanced mesh for all 67
 * (switch-parts.ts has the shapes, switch-looks.ts the colours): bottom housings, top housings,
 * stems, springs, and the metal contacts with their legs.
 *
 * The stem travels with its key and squashes the spring under it; the rest stays put. Pulling a
 * switch out lifts all of it.
 */
export interface Switches {
  /** One layer of the board, lifted as a whole when it is pulled apart. */
  group: Group;
  /** Push key `index`'s stem down by `millimetres`, with its key. */
  setTravel(index: number, millimetres: number): void;
  /** Push key `index`'s stem down by a further `millimetres`: a colour change passing through (colour/recolour.ts). */
  setDip(index: number, millimetres: number): void;
  /** Lift the whole of switch `index` out of the board by `millimetres`. */
  setPull(index: number, millimetres: number): void;
  /** Upload any changes made since the last call. Returns true if there were any. */
  commit(): boolean;
}

export function createSwitches(lookName: SwitchLookName): Switches {
  const look = SWITCH_LOOKS[lookName];
  const group = new Group();
  group.name = 'switches';

  const part = (name: string, shape: BufferGeometry, material: Material, colour: number): InstancedMesh => {
    (material as Material & { color: { set(value: number): void } }).color.set(colour);
    const mesh = new InstancedMesh(shape, material, KEYS.length);
    mesh.name = name;
    return mesh;
  };
  // Drawn in this order: what is inside first, so a clear housing shows it.
  const contacts = part('switch contacts and legs', contactsShape(), createPartMetal('switch contacts', 0.35), look.contacts);
  const springs = part('switch springs', springShape(), createPartMetal('switch springs', 0.4), look.spring);
  const stems = part('switch stems', stemShape(), createPartPlastic('switch stems', 0.42), look.stem);
  const bottoms = part('switch bottom housings', bottomHousingShape(), createPartPlastic('switch bottoms', 0.62, look.bottom.clear), look.bottom.colour);
  const tops = part('switch top housings', topHousingShape(), createPartPlastic('switch tops', 0.3, look.top.clear), look.top.colour);
  const fixed = [contacts, bottoms, tops];
  const all = [contacts, springs, stems, bottoms, tops];
  // Inside an opaque housing the spring and the leaf can never be seen: they are not drawn.
  const inside = look.top.clear > 0 || look.bottom.clear > 0;
  springs.visible = inside;

  const matrix = new Matrix4();
  const travel = new Float32Array(KEYS.length);
  const pull = new Float32Array(KEYS.length);
  const dip = new Float32Array(KEYS.length);
  /** How far down the stem is: never past the bottom of its travel. */
  const down = (index: number): number => Math.min(travel[index] + dip[index], SWITCH.totalTravel);
  const placeSpring = (index: number): void => {
    const key = KEYS[index];
    matrix.makeScale(1, (SPRING_REST - down(index)) / SPRING_REST, 1).setPosition(key.cx, pull[index] + SPRING_BASE, key.cz);
    springs.setMatrixAt(index, matrix);
  };
  for (const key of KEYS) {
    matrix.makeTranslation(key.cx, 0, key.cz);
    for (const mesh of [...fixed, stems]) mesh.setMatrixAt(key.index, matrix);
    placeSpring(key.index);
  }
  all.forEach((mesh, order) => {
    mesh.renderOrder = order;
    // One generous bound, so a switch pulled out of the board is never culled.
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 60;
  });
  group.add(...all);

  let stemsMoved = false;
  let bodiesMoved = false;
  const place = (index: number, whole: boolean): void => {
    const key = KEYS[index];
    stems.setMatrixAt(index, matrix.makeTranslation(key.cx, pull[index] - down(index), key.cz));
    placeSpring(index);
    stemsMoved = true;
    if (!whole) return;
    matrix.makeTranslation(key.cx, pull[index], key.cz);
    for (const mesh of fixed) mesh.setMatrixAt(index, matrix);
    bodiesMoved = true;
  };

  return {
    group,
    setTravel(index, millimetres) {
      if (travel[index] === millimetres) return;
      travel[index] = millimetres;
      place(index, false);
    },
    setDip(index, millimetres) {
      if (dip[index] === millimetres) return;
      dip[index] = millimetres;
      place(index, false);
    },
    setPull(index, millimetres) {
      if (pull[index] === millimetres) return;
      pull[index] = millimetres;
      place(index, true);
    },
    commit() {
      const changed = stemsMoved || bodiesMoved;
      if (stemsMoved) stems.instanceMatrix.needsUpdate = springs.instanceMatrix.needsUpdate = true;
      if (bodiesMoved) for (const mesh of fixed) mesh.instanceMatrix.needsUpdate = true;
      stemsMoved = bodiesMoved = false;
      return changed;
    },
  };
}
