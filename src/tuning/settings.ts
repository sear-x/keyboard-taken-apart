/**
 * Every number the owner can turn while watching. The tuning panel edits this object in place;
 * the camera move and the lighting read it each frame. Angles are in degrees, lengths in
 * millimetres (the keyboard model is built in millimetres).
 */

/** Where the camera stands, described the way a photographer would. */
export interface View {
  /** Height of the camera above the desk plane, as an angle: 90 is straight down. */
  elevation: number;
  /** How far round the board the camera has walked: 0 is square on from the front. */
  azimuth: number;
  /** Distance, as a multiple of "the board just fills the screen". Bigger is further away. */
  distance: number;
  /** Lens angle. Small is a long lens (flatter), large is a wide lens (more depth). */
  fov: number;
  /** Where the camera aims: sideways, height above the desk, and front-to-back. */
  aimX: number;
  aimY: number;
  aimZ: number;
}

/** Where the main light stands, the same way. */
export interface LightAngle {
  elevation: number;
  azimuth: number;
}

export const SETTINGS = {
  scroll: {
    /** How many screens tall the page is: more means a slower move. */
    screens: 3,
    /** How quickly the picture catches up with the scroll wheel: small is silkier, large is tighter. */
    catchUp: 0.09,
    /** 0 moves in step with the scroll; 1 eases gently out of the start and into the end. */
    ease: 0.6,
  },
  start: {
    elevation: 89,
    azimuth: 0,
    distance: 1.4,
    fov: 24,
    aimX: 0,
    aimY: 12,
    aimZ: 0,
  } as View,
  end: {
    elevation: 23,
    azimuth: -34,
    distance: 1.18,
    fov: 30,
    aimX: 0,
    aimY: 14,
    aimZ: 0,
  } as View,
  light: {
    /** The main light: brightness, then where it stands at the start and end of the move. */
    keyIntensity: 2.4,
    keyStart: { elevation: 50, azimuth: 140 } as LightAngle,
    keyEnd: { elevation: 32, azimuth: -72 } as LightAngle,
    /** How dark the main light's shadows are, 0..1. */
    shadow: 0.85,
    /** The soft light from the studio around the board, and how far it turns during the move. */
    studioIntensity: 0.9,
    studioTurnStart: 0,
    studioTurnEnd: -40,
    /** The soft shadow the board leaves on the floor right under it. */
    contact: 0.6,
  },
  look: {
    exposure: 1.05,
  },
};

export type Settings = typeof SETTINGS;
