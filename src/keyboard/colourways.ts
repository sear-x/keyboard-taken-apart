/**
 * The colourways a visitor can choose on the first screen. Plain numbers and words, no 3D
 * library: the picker on the page and the board both read this.
 *
 * A colourway is the keycaps and the case that suits them, described by what it looks like and
 * not by any maker's name for it. Each also brings its own room: the page's colours for a
 * colourway are in src/styles/tokens.css under the same name.
 *
 * All four are built the same quiet way as the first: two close tones for the keys, one strong
 * colour for Esc alone, and a room in the same family. Three rooms are paper; `stone` is the
 * owner's own board (grey keys in a dark grey case) and has the one dark room.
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
  chalk: {
    label: 'Chalk and cobalt',
    says: 'White letter keys, pale grey outer keys, a cobalt blue Esc. White case, in a bright paper room.',
    alpha: 0xf2f0ea,
    mod: 0xd3d0c8,
    accent: 0x2444d8,
    case: 0xe4e5e6,
  },
  stone: {
    label: 'Stone and periwinkle',
    says: 'Pale grey letter keys, dark grey outer keys, a periwinkle Esc. Dark grey case, in a dark room.',
    alpha: 0xc6c4bf,
    mod: 0x4a4c51,
    accent: 0x8b8de8,
    case: 0x3a3c41,
  },
  sage: {
    label: 'Sage and cream',
    says: 'Sage green letter keys, cream outer keys, a deep green Esc. Pale case, in a pale green room.',
    alpha: 0x9fb5a2,
    mod: 0xece7da,
    accent: 0x2c5a41,
    case: 0xdfe2da,
  },
  rose: {
    label: 'Rose and oxblood',
    says: 'Dusty rose letter keys, blush outer keys, an oxblood Esc. Pale case, in a blush room.',
    alpha: 0xc69c97,
    mod: 0xf2e4dc,
    accent: 0x74222a,
    case: 0xeadfd9,
  },
} as const satisfies Record<string, ColourwayDef>;

export type Colourway = keyof typeof COLOURWAYS;
export const COLOURWAY_NAMES = Object.keys(COLOURWAYS) as Colourway[];
export const DEFAULT_COLOURWAY: Colourway = 'chalk';
