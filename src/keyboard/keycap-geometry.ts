import { BufferAttribute, BufferGeometry } from 'three';
import { KEYCAP } from './dimensions';
import { CAP_DETAIL as DETAIL, capBaseWidth, capTopArea } from './shape';

export { capBaseWidth, capTopArea };

/**
 * A Cherry-profile keycap built from stacked rings (DECISIONS.md D-025).
 *
 * Every ring is the same rounded rectangle with the same number of points, so neighbouring rings
 * stitch into quads. From the bottom: a small bevel, the drafted walls, a quarter-round fillet onto
 * the top, then rings shrinking to the centre of the dished top face. All vertices are shared, so
 * normals are smooth everywhere and no edge is a hard crease.
 *
 * Local frame: origin at the centre of the base on its bottom edge, +y up, +z toward the typist.
 */
export interface CapShape {
  /** Width in key units. */
  widthUnits: number;
  /** Index into the Cherry row tables: 0 is the number row. */
  profile: number;
  /** Space bars are domed front to back instead of dished side to side. */
  convex: boolean;
}

interface Ring {
  hx: number;
  hz: number;
  r: number;
  /** Centre offset along z. */
  oz: number;
  y: number;
  /** 0 on the walls, 1 on the top face: drives the tilt, the dish and the legend mask. */
  top: number;
  /** Baked occlusion: 1 is open to the sky, lower is tucked between neighbours. */
  ao: number;
}

const CORNER_SEGMENTS = 5;

/** Points round a rounded rectangle, always in the same order and count for given segment counts. */
function ringPoints(ring: Ring, edgeX: number, edgeZ: number, out: number[]): void {
  const r = Math.min(ring.r, ring.hx, ring.hz);
  const ix = ring.hx - r;
  const iz = ring.hz - r;
  const corner = (cx: number, cz: number, start: number) => {
    for (let i = 0; i <= CORNER_SEGMENTS; i += 1) {
      const a = start + (i / CORNER_SEGMENTS) * (Math.PI / 2);
      out.push(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  };
  const edge = (x0: number, z0: number, x1: number, z1: number, segments: number) => {
    for (let i = 1; i < segments; i += 1) {
      const t = i / segments;
      out.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    }
  };
  corner(ix, iz, 0);
  edge(ix, ring.hz, -ix, ring.hz, edgeX);
  corner(-ix, iz, Math.PI / 2);
  edge(-ring.hx, iz, -ring.hx, -iz, edgeZ);
  corner(-ix, -iz, Math.PI);
  edge(-ix, -ring.hz, ix, -ring.hz, edgeX);
  corner(ix, -iz, Math.PI * 1.5);
  edge(ring.hx, -iz, ring.hx, iz, edgeZ);
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function createKeycapGeometry(shape: CapShape): BufferGeometry {
  const height = KEYCAP.cherryRowHeights[shape.profile];
  const tilt = Math.tan((KEYCAP.cherryRowTilts[shape.profile] * Math.PI) / 180);
  const baseHx = capBaseWidth(shape.widthUnits) / 2;
  const baseHz = KEYCAP.base / 2;
  const area = capTopArea(shape.widthUnits);
  const f = DETAIL.topFillet;

  const rings: Ring[] = [];

  // Bottom bevel.
  rings.push({ hx: baseHx - DETAIL.bottomBevel, hz: baseHz - DETAIL.bottomBevel, r: DETAIL.baseCornerRadius, oz: 0, y: 0, top: 0, ao: 0.45 });

  // Walls, drafted from the base to where the fillet starts.
  const wallTop = height - f;
  // The rings just inside each end keep the wall's shading flat right up to the bevel and fillet.
  for (const t of [0, 0.06, 0.5, 0.94, 1]) {
    rings.push({
      hx: mix(baseHx, area.halfWidth, t),
      hz: mix(baseHz, area.halfDepth, t),
      r: mix(DETAIL.baseCornerRadius, DETAIL.topCornerRadius, t),
      oz: mix(0, area.centreZ, t),
      y: mix(DETAIL.bottomBevel, wallTop, t),
      top: 0,
      // Cream walls facing each other bounce light back and forth: the valley between two caps is
      // dim, never black (M1 review, finding 1).
      ao: mix(0.62, 1, Math.pow(t, 0.6)),
    });
  }

  // Fillet: a quarter circle from the wall onto the top.
  for (const degrees of [30, 60, 90]) {
    const a = (degrees * Math.PI) / 180;
    const inset = f * (1 - Math.cos(a));
    rings.push({
      hx: area.halfWidth - inset,
      hz: area.halfDepth - inset,
      r: Math.max(DETAIL.topCornerRadius - inset, 0.4),
      oz: area.centreZ,
      y: wallTop + f * Math.sin(a),
      top: Math.sin(a),
      ao: 1,
    });
  }

  // Top face, shrinking toward the centre.
  const rimHx = area.halfWidth - f;
  const rimHz = area.halfDepth - f;
  for (const k of [0.93, 0.6, 0.3]) {
    rings.push({
      hx: rimHx * k,
      hz: rimHz * k,
      r: Math.max((DETAIL.topCornerRadius - f) * k, 0.05),
      oz: area.centreZ,
      y: height,
      top: 1,
      ao: 1,
    });
  }

  const edgeX = shape.convex ? 4 : 8;
  const edgeZ = shape.convex ? 6 : 3;

  /** Height change from the dish (or dome) at a point on the top, before the top weight is applied. */
  const surface = (x: number, zFromCentre: number): number => {
    if (shape.convex) {
      const n = Math.min(Math.abs(zFromCentre) / rimHz, 1);
      return DETAIL.convexHeight * (1 - n * n) - DETAIL.convexHeight;
    }
    const n = Math.min(Math.abs(x) / rimHx, 1);
    return -KEYCAP.dishDepth * (1 - n * n);
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const data: number[] = [];
  const flat: number[] = [];
  let perRing = 0;

  const pushVertex = (x: number, z: number, ring: Ring) => {
    const zc = z; // relative to the ring centre
    // Tilt is a shear about the top's centre line, growing from nothing at the base.
    const wall = Math.min(Math.max((ring.y - DETAIL.bottomBevel) / (wallTop - DETAIL.bottomBevel), 0), 1);
    const y = ring.y + zc * tilt * wall + surface(x, zc) * ring.top;
    positions.push(x, y, z + ring.oz);
    uvs.push(0.5 + (x / area.halfWidth) * 0.5, 0.5 - (zc / area.halfDepth) * 0.5);
    data.push(ring.top, ring.ao);
  };

  for (const ring of rings) {
    flat.length = 0;
    ringPoints(ring, edgeX, edgeZ, flat);
    perRing = flat.length / 2;
    for (let i = 0; i < perRing; i += 1) pushVertex(flat[i * 2], flat[i * 2 + 1], ring);
  }
  // Centre of the top.
  const last = rings[rings.length - 1];
  pushVertex(0, 0, { ...last, hx: 0, hz: 0 });
  const centre = positions.length / 3 - 1;

  const indices: number[] = [];
  for (let ringIndex = 0; ringIndex < rings.length - 1; ringIndex += 1) {
    const a = ringIndex * perRing;
    const b = a + perRing;
    for (let i = 0; i < perRing; i += 1) {
      const j = (i + 1) % perRing;
      indices.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }
  const top = (rings.length - 1) * perRing;
  for (let i = 0; i < perRing; i += 1) indices.push(top + i, centre, top + ((i + 1) % perRing));

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('capData', new BufferAttribute(new Float32Array(data), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // The ring order above decides which way the faces point. Check once and turn them if needed.
  if (geometry.attributes.normal.getY(centre) < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = swap;
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
  }
  return geometry;
}
