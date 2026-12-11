/**
 * What each class of device is asked to draw. Decided once at start-up (DECISIONS.md D-029).
 */
export interface Quality {
  tier: 'desktop' | 'touch';
  /** Upper bound on device pixel ratio. Above this the extra pixels cost more than they show. */
  maxPixelRatio: number;
  /**
   * Edge length in pixels of each face of the lighting environment, for the review-only lighting
   * comparisons. three.js never goes below 256, so both tiers use that (M2 review, finding 10).
   */
  environmentSize: number;
  /** Edge length in pixels of the contact-shadow texture under the board. */
  contactShadowSize: number;
  /** The main light casts real shadows between the keycaps. Redrawn only when a key moves. */
  keyShadows: boolean;
  /** Edge length in pixels of the keycap legend atlas. */
  legendAtlasSize: number;
}

const DESKTOP: Quality = {
  tier: 'desktop',
  maxPixelRatio: 2,
  environmentSize: 256,
  contactShadowSize: 1024,
  keyShadows: true,
  // 2048 gives 20 pixels per millimetre of keycap, more than the closest view shows. 4096 cost
  // four times the memory and start-up time for nothing visible (M1 review, finding 12).
  legendAtlasSize: 2048,
};

const TOUCH: Quality = {
  tier: 'touch',
  maxPixelRatio: 1.5,
  environmentSize: 256,
  contactShadowSize: 512,
  keyShadows: false,
  legendAtlasSize: 2048,
};

/**
 * Phones and tablets both get the lighter tier: a tablet has a phone's graphics chip behind a much
 * bigger screen. A laptop with a touch screen still counts as desktop, because its main pointer is
 * a mouse or trackpad.
 */
export function getQuality(): Quality {
  return matchMedia('(pointer: coarse)').matches ? TOUCH : DESKTOP;
}
