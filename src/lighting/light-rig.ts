import { Vector3, type DirectionalLight } from 'three';
import { KEY_SHADOW } from './studio';

/**
 * What one section of the page asks of the main light. A section writes to its own claim each
 * frame and never touches the light (M4 round, item 13; DECISIONS.md D-119).
 */
export interface LightClaim {
  /** How much of the light is this section's, 0..1. */
  share: number;
  /** How dark the main light's shadows should be here, 0..1. */
  strength: number;
  /** How far above the board at rest this section has lifted anything, millimetres: the shadow picture must reach it. */
  top: number;
}

export interface LightRig {
  /** A new claim, blended after the ones made before it (page order). */
  claim(): LightClaim;
  /** Something that casts a shadow has moved: redraw the shadows on the next `apply`. */
  touch(): void;
  /** Blend every claim and set the light. Once per frame, before drawing. */
  apply(): void;
}

/** Room left round the board inside the shadow picture, millimetres. */
const SHADOW_MARGIN = 14;

/**
 * The one owner of the main light's shadows. Sections down the page say what they want; this
 * blends between them by each one's share and sets the light once per frame:
 *  - how dark the shadows are;
 *  - how much the shadow picture covers, widened to take in anything lifted above the board.
 * With `enabled` false (phones: no shadows from the main light) it does nothing.
 */
export function createLightRig(
  key: DirectionalLight,
  board: { halfWidth: number; halfDepth: number; height: number },
  enabled: boolean,
): LightRig {
  const claims: LightClaim[] = [];
  // The light's own sideways and upward directions, to measure the board as the light sees it.
  const toLight = key.position.clone().normalize();
  const across = new Vector3(0, 1, 0).cross(toLight).normalize();
  const up = toLight.clone().cross(across);
  const lightDistance = key.position.length();
  const corner = new Vector3();
  let fittedTop = 0;
  let stale = false;

  const fit = (top: number): void => {
    const camera = key.shadow.camera;
    let left: number = KEY_SHADOW.left;
    let right: number = KEY_SHADOW.right;
    let high: number = KEY_SHADOW.top;
    let low: number = KEY_SHADOW.bottom;
    let near: number = KEY_SHADOW.near;
    if (top > 0) {
      let nearest = lightDistance;
      const height = board.height + top;
      for (let i = 0; i < 4; i += 1) {
        corner.set(i & 1 ? board.halfWidth : -board.halfWidth, height, i & 2 ? board.halfDepth : -board.halfDepth);
        left = Math.min(left, corner.dot(across) - SHADOW_MARGIN);
        right = Math.max(right, corner.dot(across) + SHADOW_MARGIN);
        low = Math.min(low, corner.dot(up) - SHADOW_MARGIN);
        high = Math.max(high, corner.dot(up) + SHADOW_MARGIN);
        nearest = Math.min(nearest, lightDistance - corner.dot(toLight));
      }
      near = Math.min(KEY_SHADOW.near, nearest - SHADOW_MARGIN);
    }
    camera.left = left;
    camera.right = right;
    camera.top = high;
    camera.bottom = low;
    camera.near = near;
    camera.updateProjectionMatrix();
  };

  return {
    claim() {
      const claim: LightClaim = { share: 0, strength: KEY_SHADOW.intensity, top: 0 };
      claims.push(claim);
      return claim;
    },
    touch() {
      stale = true;
    },
    apply() {
      if (!enabled) return;
      let strength: number = KEY_SHADOW.intensity;
      let top = 0;
      for (const claim of claims) {
        if (claim.share <= 0) continue;
        strength += (claim.strength - strength) * Math.min(claim.share, 1);
        top = Math.max(top, claim.top);
      }
      if (strength !== key.shadow.intensity) key.shadow.intensity = strength;
      if (top !== fittedTop) {
        fit(top);
        fittedTop = top;
        stale = true;
      }
      if (stale) {
        key.shadow.needsUpdate = true;
        stale = false;
      }
    },
  };
}
