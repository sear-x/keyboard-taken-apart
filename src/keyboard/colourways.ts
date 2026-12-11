/**
 * The colourways a visitor can choose on the first screen. Plain numbers and words, no 3D
 * library: the picker on the page and the board both read this.
 *
 * A colourway is the keycaps and the case that suits them, described by what it looks like and
 * not by any maker's name for it. Each also brings its own room: the page's colours for a
 * colourway are in src/styles/tokens.css under the same name.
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
  signal: {
    label: 'Graphite and orange',
    says: 'Graphite letter keys with pale legends, black outer keys, an orange Esc. Silver case, in a dark blue room.',
    alpha: 0x454a56,
    mod: 0x1e2025,
    accent: 0xf0562a,
    case: 0xcfd2d6,
  },
  moss: {
    label: 'Sage and forest',
    says: 'Sage green letter keys, deep forest outer keys, an ochre Esc. Dark green case, in a green room.',
    alpha: 0x86a48c,
    mod: 0x2b4637,
    accent: 0xe0a436,
    case: 0x2c3832,
  },
  wine: {
    label: 'Oxblood and blush',
    says: 'Oxblood letter keys with pale legends, blush outer keys, a saffron Esc. Rose-gold case, in a wine-red room.',
    alpha: 0x7c2a2e,
    mod: 0xedd9d0,
    accent: 0xf2c14e,
    case: 0xc9a08e,
  },
  chalk: {
    label: 'Chalk and cobalt',
    says: 'White letter keys, pale grey outer keys, a cobalt blue Esc. White case, in a bright paper room.',
    alpha: 0xf2f0ea,
    mod: 0xd3d0c8,
    accent: 0x2444d8,
    case: 0xe4e5e6,
  },
} as const satisfies Record<string, ColourwayDef>;

export type Colourway = keyof typeof COLOURWAYS;
export const COLOURWAY_NAMES = Object.keys(COLOURWAYS) as Colourway[];
export const DEFAULT_COLOURWAY: Colourway = 'signal';
