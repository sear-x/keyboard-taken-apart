/**
 * How the switch's parts are coloured, and whether its housings are clear.
 *
 * Every part of the switch is a shape of its own (switch-parts.ts), so its colour and clearness
 * are one line each here. The site shows `periwinkle`, the owner's own switch. The others are
 * kept for comparison: in the dev server `?switch=<name>` shows the board with each.
 *
 * Colours here are plain readings of the real parts, not styled; the design pass owns them.
 */
export interface SwitchLook {
  /** Top housing. `clear` 0 is solid; towards 1 it is see-through. */
  top: { colour: number; clear: number };
  bottom: { colour: number; clear: number };
  stem: number;
  spring: number;
  /** The contact leaf and the two legs: gold-plated on every switch here. */
  contacts: number;
}

export const SWITCH_LOOKS = {
  /**
   * The owner's own switch, read again from their close photos: a pale powder-blue top housing, a
   * soft grey-mint bottom, a lavender stem and gold legs. Pastel and solid, not clear. This is the
   * one the site shows.
   */
  'periwinkle': {
    top: { colour: 0xb2c9ea, clear: 0 },
    bottom: { colour: 0xa2d0c1, clear: 0 },
    stem: 0x7e77da,
    spring: 0xc3c6ca,
    contacts: 0xc8a55a,
  },
  /** Dark housings in two tones, a bone stem and a gold spring, so each part tells from the next. */
  'black': {
    top: { colour: 0x2b2d33, clear: 0 },
    bottom: { colour: 0x15161a, clear: 0 },
    stem: 0xe4dfd2,
    spring: 0xc8a55a,
    contacts: 0xc8a55a,
  },
  /**
   * Cherry MX2A Red, RGB housing: clear top, red stem. Maker's sheet: linear, 45 cN to actuate,
   * 30 cN at the top, 100 cN at the bottom, 2.0 mm pre-travel, 4.0 mm total.
   */
  'clear-red': {
    top: { colour: 0xe9eef0, clear: 0.72 },
    bottom: { colour: 0xe4e6e4, clear: 0.35 },
    stem: 0xc2272d,
    spring: 0xb9bcc0,
    contacts: 0xc8a55a,
  },
  /**
   * Gateron G Pro 3.0 Yellow: clear polycarbonate top, white nylon bottom, yellow stem. As sold:
   * linear, 50 ± 15 gf, 2.0 ± 0.6 mm pre-travel, 4.0 mm total at most.
   */
  'clear-yellow': {
    top: { colour: 0xe9eef0, clear: 0.72 },
    bottom: { colour: 0xe8e6df, clear: 0 },
    stem: 0xe7b416,
    spring: 0xb9bcc0,
    contacts: 0xc8a55a,
  },
  /**
   * Gateron Ink Black V2: smoky see-through black housings, black stem. As sold: linear, 60 gf,
   * 2.0 mm, 4.0 mm. Measured by a test lab: 54 gf at 2.4 mm, bottom at 3.9 mm under 67 gf.
   */
  'smoky': {
    top: { colour: 0x26282c, clear: 0.5 },
    bottom: { colour: 0x1c1d20, clear: 0.4 },
    stem: 0x101113,
    spring: 0xc8a55a,
    contacts: 0xc8a55a,
  },
} as const satisfies Record<string, SwitchLook>;

export type SwitchLookName = keyof typeof SWITCH_LOOKS;
export const SWITCH_LOOK_NAMES = Object.keys(SWITCH_LOOKS) as SwitchLookName[];
export const DEFAULT_SWITCH_LOOK: SwitchLookName = 'periwinkle';
