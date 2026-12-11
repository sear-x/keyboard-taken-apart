import { BufferAttribute, BufferGeometry } from 'three';

/**
 * Moulded shapes. A moulded part is a rounded rectangle (or a circle) whose size changes with
 * height: a housing's sloping sides, the lid with its opening, the hollow inside. `loft` joins a
 * list of such outlines, in the order a finger would trace the part's skin, into one surface that
 * is smooth round each outline and crisp where the skin turns a corner.
 */
export interface Ring {
  /** Size across (x) and front to back (z), millimetres. */
  w: number;
  d: number;
  /** Height. */
  y: number;
  /** Corner radius. As large as half the smaller side, it makes a circle or a pill. */
  r?: number;
  /** Centre, if not on the part's own axis. */
  x?: number;
  z?: number;
  /** The skin bends gently here instead of turning a corner. */
  soft?: boolean;
}

const POINT = 0.002;

/** A ring so small it is a point: closes the surface at an end. */
export const point = (y: number, x = 0, z = 0): Ring => ({ w: POINT, d: POINT, y, x, z });

/** A circle, as a ring. */
export const round = (radius: number, y: number, x = 0, z = 0, soft = false): Ring => ({ w: radius * 2, d: radius * 2, y, r: radius, x, z, soft });

/**
 * The surface through `rings`, in order. Trace the outside upward and the solid stays on the
 * inside; carry on over the top and down a hollow, and the hollow's walls face inward as they
 * should. `corner` is how many flats each rounded corner is made of.
 */
export function loft(rings: readonly Ring[], corner = 4): BufferGeometry {
  const per = 4 * (corner + 1);
  // Each ring: its points, and the level direction that faces out of the ring at each point.
  const points: number[][] = [];
  const outs: number[][] = [];
  for (const ring of rings) {
    const hw = ring.w / 2;
    const hd = ring.d / 2;
    const r = Math.min(ring.r ?? 0.2, hw, hd);
    const p: number[] = [];
    const o: number[] = [];
    for (let quarter = 0; quarter < 4; quarter += 1) {
      const cx = (quarter === 0 || quarter === 3 ? 1 : -1) * (hw - r) + (ring.x ?? 0);
      const cz = (quarter < 2 ? 1 : -1) * (hd - r) + (ring.z ?? 0);
      for (let step = 0; step <= corner; step += 1) {
        const angle = ((quarter + step / corner) * Math.PI) / 2;
        const ox = Math.cos(angle);
        const oz = Math.sin(angle);
        p.push(cx + ox * r, ring.y, cz + oz * r);
        o.push(ox, oz);
      }
    }
    points.push(p);
    outs.push(o);
  }

  // One band between each ring and the next, with normals of its own at both edges.
  const bands = rings.length - 1;
  const normals: Float32Array[] = [];
  for (let band = 0; band < bands; band += 1) {
    const a = points[band];
    const b = points[band + 1];
    const n = new Float32Array(per * 3);
    for (let k = 0; k < per; k += 1) {
      const ox = outs[band][k * 2];
      const oz = outs[band][k * 2 + 1];
      // Along the skin from this ring to the next: how far it goes outward, and how far up.
      const out = (b[k * 3] - a[k * 3]) * ox + (b[k * 3 + 2] - a[k * 3 + 2]) * oz;
      const up = b[k * 3 + 1] - a[k * 3 + 1];
      const length = Math.hypot(out, up) || 1;
      n[k * 3] = (ox * up) / length;
      n[k * 3 + 1] = -out / length;
      n[k * 3 + 2] = (oz * up) / length;
    }
    normals.push(n);
  }

  const position: number[] = [];
  const normal: number[] = [];
  const corners = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const facing = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const push = (order: readonly number[]): void => {
    for (const i of order) {
      position.push(corners[i * 3], corners[i * 3 + 1], corners[i * 3 + 2]);
      normal.push(facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]);
    }
  };
  const triangle = (): void => {
    const ux = corners[3] - corners[0];
    const uy = corners[4] - corners[1];
    const uz = corners[5] - corners[2];
    const vx = corners[6] - corners[0];
    const vy = corners[7] - corners[1];
    const vz = corners[8] - corners[2];
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-12) return;
    // Wound so that its face agrees with its normals.
    const agrees = fx * (facing[0] + facing[3] + facing[6]) + fy * (facing[1] + facing[4] + facing[7]) + fz * (facing[2] + facing[5] + facing[8]) >= 0;
    push(agrees ? [0, 1, 2] : [0, 2, 1]);
  };
  const set = (slot: number, band: number, end: 0 | 1, k: number): void => {
    const ring = band + end;
    const p = points[ring];
    const own = normals[band];
    let nx = own[k * 3];
    let ny = own[k * 3 + 1];
    let nz = own[k * 3 + 2];
    // A soft ring shares its normal with the band on its other side.
    const other = end === 0 ? band - 1 : band + 1;
    if (rings[ring].soft && other >= 0 && other < bands) {
      const next = normals[other];
      nx += next[k * 3];
      ny += next[k * 3 + 1];
      nz += next[k * 3 + 2];
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length;
      ny /= length;
      nz /= length;
    }
    corners[slot * 3] = p[k * 3];
    corners[slot * 3 + 1] = p[k * 3 + 1];
    corners[slot * 3 + 2] = p[k * 3 + 2];
    facing[slot * 3] = nx;
    facing[slot * 3 + 1] = ny;
    facing[slot * 3 + 2] = nz;
  };

  for (let band = 0; band < bands; band += 1) {
    for (let k = 0; k < per; k += 1) {
      const next = (k + 1) % per;
      set(0, band, 0, k);
      set(1, band, 0, next);
      set(2, band, 1, next);
      triangle();
      set(0, band, 0, k);
      set(1, band, 1, next);
      set(2, band, 1, k);
      triangle();
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  return geometry;
}

/** A solid with one outline all the way up, closed top and bottom, with a small bevel round both ends. */
export function slab(w: number, d: number, y0: number, y1: number, r = 0.2, x = 0, z = 0, bevel = 0.12, corner = 3): BufferGeometry {
  const b = Math.min(bevel, (y1 - y0) / 3, w / 3, d / 3);
  const inner = { w: w - 2 * b, d: d - 2 * b, r: Math.max(r - b, 0.02), x, z };
  const outer = { w, d, r, x, z };
  return loft([point(y0, x, z), { ...inner, y: y0 }, { ...outer, y: y0 + b }, { ...outer, y: y1 - b }, { ...inner, y: y1 }, point(y1, x, z)], corner);
}

/** An upright round rod, closed at both ends, its top end rounded off by `tip`. */
export function rod(radius: number, y0: number, y1: number, x = 0, z = 0, tip = 0.15, corner = 3): BufferGeometry {
  const t = Math.min(tip, radius * 0.6, (y1 - y0) / 3);
  return loft([point(y0, x, z), round(radius - t, y0, x, z), round(radius, y0 + t, x, z), round(radius, y1 - t, x, z), round(radius - t, y1, x, z), point(y1, x, z)], corner);
}
