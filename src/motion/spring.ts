/**
 * A damped spring solved exactly, not approximated step by step.
 *
 * Key springs are very stiff. Stepping a stiff spring with simple arithmetic blows up when a frame
 * is slow. The closed-form solution below gives the true position after any length of time, so one
 * step of 1 s lands in the same place as sixty steps of 1/60 s, at any frame rate.
 */
export interface SpringState {
  position: number;
  velocity: number;
}

export interface SpringConfig {
  /** Force per unit of displacement. */
  stiffness: number;
  /** Force per unit of velocity. */
  damping: number;
  /** Defaults to 1. */
  mass?: number;
}

/** Moves `state` toward `target` by `seconds`. Mutates and returns `state`. */
export function stepSpring(state: SpringState, target: number, config: SpringConfig, seconds: number): SpringState {
  if (seconds <= 0) return state;

  const mass = config.mass ?? 1;
  const w0 = Math.sqrt(config.stiffness / mass); // natural frequency
  const zeta = config.damping / (2 * Math.sqrt(config.stiffness * mass)); // damping ratio
  const x0 = state.position - target;
  const v0 = state.velocity;
  const t = seconds;

  let x: number;
  let v: number;

  if (zeta < 1 - 1e-6) {
    // Under-damped: overshoots and rings.
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * w0 * t);
    const cos = Math.cos(wd * t);
    const sin = Math.sin(wd * t);
    x = decay * (x0 * cos + ((v0 + zeta * w0 * x0) / wd) * sin);
    v = decay * (v0 * cos - ((zeta * w0 * v0 + w0 * w0 * x0) / wd) * sin);
  } else if (zeta > 1 + 1e-6) {
    // Over-damped: creeps home without overshoot.
    const root = w0 * Math.sqrt(zeta * zeta - 1);
    const r1 = -zeta * w0 + root;
    const r2 = -zeta * w0 - root;
    const c2 = (v0 - r1 * x0) / (r2 - r1);
    const c1 = x0 - c2;
    const e1 = Math.exp(r1 * t);
    const e2 = Math.exp(r2 * t);
    x = c1 * e1 + c2 * e2;
    v = c1 * r1 * e1 + c2 * r2 * e2;
  } else {
    // Critically damped: fastest return with no overshoot.
    const decay = Math.exp(-w0 * t);
    const k = v0 + w0 * x0;
    x = decay * (x0 + k * t);
    v = decay * (v0 - k * w0 * t);
  }

  state.position = target + x;
  state.velocity = v;
  return state;
}

/** True once the spring is close enough to rest that drawing another frame would change nothing. */
export function isAtRest(state: SpringState, target: number, epsilon = 1e-4): boolean {
  return Math.abs(state.position - target) < epsilon && Math.abs(state.velocity) < epsilon;
}
