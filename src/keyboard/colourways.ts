/**
 * The colourways a visitor can choose on the first screen (owner's round after M4, item 2;
 * DECISIONS.md D-121). Plain numbers and words, no 3D library: the picker on the page and the
 * board both read this.
 *
 * Each is a combination keyboard people actually build, described by what it looks like and not
 * by any maker's name for it. A colourway is the keycaps and the case that suits them.
 */
export interface ColourwayDef {
  /** What the picker calls it. */
  label: string;
  /** One plain sentence, read out with the label. */
  says: string;
  alpha: number;
  mod: number;
  accent: number;
  case: number;
}

export const COLOURWAYS = {
  harbour: {
    label: 'Cream and navy',
    says: 'Cream letter keys, navy outer keys, a coral Esc. Mid-grey case.',
    alpha: 0xe5e2d9,
    mod: 0x27364f,
    accent: 0xd0573d,
    case: 0x5d6063,
  },
  classic: {
    label: 'Beige and grey',
    says: 'Beige letter keys, grey outer keys, a red Esc. Silver case.',
    alpha: 0xe9e2d0,
    mod: 0x8c8a84,
    accent: 0xb8452f,
    case: 0xd2d4d5,
  },
  botanic: {
    label: 'Cream and green',
    says: 'Cream letter keys, dark green outer keys, an ochre Esc. Dark grey case.',
    alpha: 0xe7e1d1,
    mod: 0x2f4b40,
    accent: 0xd29a3a,
    case: 0x33363a,
  },
  night: {
    label: 'Charcoal',
    says: 'Charcoal letter keys with pale legends, black outer keys, a yellow Esc. Dark grey case.',
    alpha: 0x3f4247,
    mod: 0x232529,
    accent: 0xd4a72c,
    case: 0x33363a,
  },
} as const satisfies Record<string, ColourwayDef>;

export type Colourway = keyof typeof COLOURWAYS;
export const COLOURWAY_NAMES = Object.keys(COLOURWAYS) as Colourway[];
export const DEFAULT_COLOURWAY: Colourway = 'harbour';
