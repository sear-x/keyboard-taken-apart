/**
 * A CSS-style cubic-bezier easing as a function of progress 0..1, so motion drawn in the 3D scene
 * can use exactly the same named curves as the page's CSS.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (progress: number) => number {
  const curve = (a: number, b: number, t: number) => {
    const u = 1 - t;
    return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
  };
  const slope = (a: number, b: number, t: number) => {
    const u = 1 - t;
    return 3 * u * u * a + 6 * u * t * (b - a) + 3 * t * t * (1 - b);
  };
  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    // Find the curve parameter whose x is `progress`: Newton's method, then bisection if it stalls.
    let t = progress;
    for (let i = 0; i < 8; i += 1) {
      const error = curve(x1, x2, t) - progress;
      if (Math.abs(error) < 1e-6) return curve(y1, y2, t);
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
    }
    let lo = 0;
    let hi = 1;
    t = progress;
    for (let i = 0; i < 24; i += 1) {
      const x = curve(x1, x2, t);
      if (Math.abs(x - progress) < 1e-6) break;
      if (x < progress) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return curve(y1, y2, t);
  };
}

/** The strong ease-out used across the site for things that arrive or spread. */
export const easeOut = cubicBezier(0.23, 1, 0.32, 1);

/**
 * A gentle ease-out (the standard "ease-out quad"), for something that travels a distance the eye
 * should follow, like the opening's pen and fill front. The strong curve above spends three
 * quarters of its travel in the first third of its time, which is right for a thing arriving and
 * wrong for a sweep: the sweep would be over before it could be seen.
 */
export const easeOutGentle = cubicBezier(0.25, 0.46, 0.45, 0.94);

/**
 * A mild ease-in-out (the standard "ease-in-out sine"), for motion that is tied to the visitor's
 * own scrolling. A strong curve there leaves stretches where scrolling seems to do nothing and
 * then everything; this one only rounds the start and the stop.
 */
export const easeInOutSine = cubicBezier(0.37, 0, 0.63, 1);
