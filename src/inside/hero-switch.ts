import { AdditiveBlending, Color, Group, Mesh, MeshBasicMaterial, SphereGeometry, type BufferGeometry, type Material, type MeshStandardMaterial } from 'three';
import { createPartMetal, createPartPlastic } from '../keyboard/blocks';
import { SWITCH } from '../keyboard/dimensions';
import { SWITCH_LOOKS, type SwitchLookName } from '../keyboard/switch-looks';
import {
  CONTACT,
  SPRING_BASE,
  SPRING_REST,
  bottomHousingShape,
  createCoil,
  fixedContactShape,
  leafFootShape,
  leafLean,
  leafShape,
  stemShape,
  topHousingShape,
} from '../keyboard/switch-parts';

/**
 * One switch made to be looked at closely: the same shapes as the 67 on the board, cut finer, each
 * part a thing of its own so the switch can come apart, turn to glass and be pressed.
 *
 * It stands in for the board's own switch under one key while that key is being shown
 * (inside/section.ts); the board's is hidden for as long.
 */
export interface HeroSwitch {
  group: Group;
  /** Where it stands, in the plate's frame: the middle of its key, and how far it has been lifted. */
  place(x: number, lift: number, z: number): void;
  /** How far apart its parts are, 0 (a whole switch) to 1. */
  setApart(amount: number): void;
  /** How see-through the two housings are, 0 (solid) to 1 (glass). */
  setGlass(amount: number): void;
  /** How far down the stem is, millimetres. */
  setDepth(millimetres: number): void;
  /** How much of its own colour it shows, 1 (all) down to the dark of a switch under its cap. */
  setShade(level: number): void;
  /** The flash where the contacts meet, 0..1. */
  setSpark(amount: number): void;
  /** Heights of its parts' middles above where it stands, as they are now, top first: top housing, stem, spring, contacts, bottom housing. */
  readonly middles: readonly number[];
  /** How far back the contacts have been drawn out. */
  readonly contactsBack: number;
}

/**
 * Millimetres each part moves when the switch is fully apart: up, and for the contacts also back.
 * Chosen so the parts' middles end evenly spaced, and so their names do (inside/section.ts).
 */
export const APART_OFFSETS = { top: 17.4, stem: 5.5, spring: 0.8, contacts: -12, contactsBack: 8, bottom: -20.5 } as const;

const GLASS = { top: 0.16, bottom: 0.24 } as const;
const FINE = 8;

export function createHeroSwitch(lookName: SwitchLookName): HeroSwitch {
  const look = SWITCH_LOOKS[lookName];
  const group = new Group();
  group.name = 'the switch seen close';

  const own: [MeshStandardMaterial, Color][] = [];
  let shade = 1;
  const plastic = (name: string, roughness: number, colour: number, glassy: boolean): MeshStandardMaterial => {
    const material = createPartPlastic(name, roughness);
    material.color.set(colour);
    own.push([material, new Color(colour)]);
    // Always of the see-through kind, so turning to glass never needs a new shader.
    material.transparent = glassy;
    return material;
  };
  const metal = (name: string, colour: number): MeshStandardMaterial => {
    const material = createPartMetal(name, 0.32);
    material.color.set(colour);
    own.push([material, new Color(colour)]);
    return material;
  };
  const part = (name: string, shape: BufferGeometry, material: Material, order: number, parent: Group = group): Mesh => {
    const mesh = new Mesh(shape, material);
    mesh.name = name;
    mesh.renderOrder = order;
    parent.add(mesh);
    return mesh;
  };

  const gold = metal('close-up contacts', look.contacts);
  gold.emissive.set(0xffb648);
  gold.emissiveIntensity = 0;
  const topMaterial = plastic('close-up top', 0.3, look.top.colour, true);
  const bottomMaterial = plastic('close-up bottom', 0.5, look.bottom.colour, true);
  const coil = createCoil(SPRING_REST, 22, 10);

  const contacts = new Group();
  group.add(contacts);
  part('fixed contact', fixedContactShape(), gold, 0, contacts);
  part('leaf foot', leafFootShape(), gold, 0, contacts);
  const leaf = new Group();
  leaf.position.set(0, CONTACT.hinge, CONTACT.leafZ);
  contacts.add(leaf);
  part('leaf', leafShape(), gold, 0, leaf);
  // Where the two meet: a point of light, shown only at the moment they touch.
  const sparkMaterial = new MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, depthTest: false });
  const spark = part('contact flash', new SphereGeometry(1, 16, 12), sparkMaterial, 5, contacts);
  spark.position.set(0, CONTACT.bump, CONTACT.leafZ + 0.5);

  const spring = part('spring', coil.shape, metal('close-up spring', look.spring), 1);
  spring.position.y = SPRING_BASE;
  const stem = part('stem', stemShape(FINE), plastic('close-up stem', 0.38, look.stem, false), 2);
  const bottom = part('bottom housing', bottomHousingShape(FINE), bottomMaterial, 3);
  const top = part('top housing', topHousingShape(FINE), topMaterial, 4);
  for (const mesh of [spring, stem, bottom, top]) mesh.frustumCulled = false;
  // Each housing is first drawn unseen, as depth alone, after the parts inside it. Its colour then
  // lands only on its nearest surface: as glass it is one clear skin over the works, never its own
  // inside walls showing through its outside, and going from solid to glass is a plain fade.
  const unseen = new MeshBasicMaterial({ colorWrite: false });
  for (const housing of [bottom, top]) {
    const depthOnly = new Mesh(housing.geometry, unseen);
    depthOnly.renderOrder = 2.5;
    depthOnly.frustumCulled = false;
    housing.add(depthOnly);
  }
  spring.frustumCulled = false;

  let apart = 0;
  let depth = 0;
  const middles = [0, 0, 0, 0, 0];
  const arrange = (): void => {
    const o = APART_OFFSETS;
    top.position.y = o.top * apart;
    stem.position.y = o.stem * apart - depth;
    spring.position.y = SPRING_BASE + o.spring * apart;
    contacts.position.set(0, o.contacts * apart, -o.contactsBack * apart);
    bottom.position.y = o.bottom * apart;
    middles[0] = top.position.y + 4.6;
    middles[1] = stem.position.y + 5.5;
    middles[2] = spring.position.y + (SPRING_REST - depth) / 2;
    middles[3] = contacts.position.y - 2.5;
    middles[4] = bottom.position.y - 1.5;
  };
  arrange();

  return {
    group,
    middles,
    get contactsBack() {
      return APART_OFFSETS.contactsBack * apart;
    },
    place(x, lift, z) {
      group.position.set(x, lift, z);
    },
    setApart(amount) {
      if (amount === apart) return;
      apart = amount;
      arrange();
    },
    setGlass(amount) {
      for (const [material, clear] of [
        [topMaterial, GLASS.top],
        [bottomMaterial, GLASS.bottom],
      ] as const) {
        material.opacity = 1 - (1 - clear) * amount;
      }
    },
    setDepth(millimetres) {
      const next = Math.min(Math.max(millimetres, 0), SWITCH.totalTravel);
      if (next === depth) return;
      depth = next;
      coil.setHeight(SPRING_REST - depth);
      // The leaf leans in toward the fixed strip (+z) as the legs let it.
      leaf.rotation.x = leafLean(depth);
      arrange();
    },
    setShade(level) {
      const next = Math.round(level * 100) / 100;
      if (next === shade) return;
      shade = next;
      for (const [material, colour] of own) material.color.copy(colour).multiplyScalar(shade);
    },
    setSpark(amount) {
      sparkMaterial.opacity = Math.min(amount, 1);
      // Touching, the two strips and their legs are one path: the whole of it lights.
      gold.emissiveIntensity = Math.min(amount, 1) * 0.85;
      spark.scale.setScalar(0.35 + 0.9 * amount);
      spark.visible = amount > 0.01;
    },
  };
}
