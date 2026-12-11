import { cameraOf, iso, pathOf, type Flat, type Projection, type SolidPaths, type Tone } from './iso-kit';

/**
 * Shapes the kit does not have, drawn by its rules (filled faces in four tones by facing, a
 * lighter top, thin edges): a prism that runs back from a cut face, a flat face on a cut, the near
 * wall of a tube, and a coil that stands upright.
 */

type Profile = ReadonlyArray<readonly [number, number]>;

const area = (points: Profile): number => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    sum += ax * by - bx * ay;
  }
  return sum / 2;
};

const closed = (points: Flat[]): string => pathOf(area(points) < 0 ? [...points].reverse() : points, true);

/** Which of the kit's four side tones a face with this level normal takes. */
function toneOf(nx: number, ny: number, projection: Projection): number {
  const { sinA, cosA } = cameraOf(projection);
  const lit = (-nx * sinA + ny * cosA + 1) / 2;
  return Math.min(3, Math.max(0, Math.floor(lit * 4)));
}

interface Face {
  d: string;
  /** 0..3 for a side tone, 4 for a top. */
  tone: number;
  depth: number;
}

const faceSvg = (face: Face): string =>
  face.tone === 4 ? `<path class="iso-top" d="${face.d}"/>` : `<path class="iso-shade" data-shade="${face.tone}" d="${face.d}"/>`;

/**
 * A prism whose outline lies on an upright plane and which runs straight back from it.
 *
 * `axis` "y": the outline is [x, height] on the plane y = `near`, and the prism runs back to
 * y = `far`. `axis` "x": the outline is [y, height] on x = `near`. Only the faces that can be seen
 * are drawn, the furthest first, the cut face last.
 */
export function prismSvg(
  outline: Profile,
  axis: 'x' | 'y',
  near: number,
  far: number,
  projection: Projection,
  tone: Tone = 'hi',
): string {
  const { sinA, cosA, sinE, cosE } = cameraOf(projection);
  const at = (u: number, z: number, along: number): Flat =>
    iso(axis === 'y' ? [u, along, z] : [along, u, z], projection);
  const counter = area(outline) > 0;
  const count = outline.length;
  const faces: Face[] = [];
  const seen: boolean[] = [];
  for (let i = 0; i < count; i++) {
    const [au, az] = outline[i];
    const [bu, bz] = outline[(i + 1) % count];
    const length = Math.hypot(bu - au, bz - az) || 1;
    // Outward normal of this edge, in the plane of the outline.
    const nu = ((counter ? 1 : -1) * (bz - az)) / length;
    const nz = ((counter ? -1 : 1) * (bu - au)) / length;
    const toward = nu * (axis === 'y' ? cosA : sinA) * cosE + nz * sinE;
    seen.push(toward > 1e-6);
    if (!seen[i]) continue;
    const mid = (au + bu) / 2;
    faces.push({
      d: closed([at(au, az, near), at(bu, bz, near), at(bu, bz, far), at(au, az, far)]),
      tone: nz > 0.6 ? 4 : axis === 'y' ? toneOf(Math.sign(nu), 0, projection) : toneOf(0, Math.sign(nu), projection),
      depth: mid * (axis === 'y' ? cosA : sinA) * cosE + ((az + bz) / 2) * sinE,
    });
  }
  faces.sort((a, b) => a.depth - b.depth);
  const cap = closed(outline.map(([u, z]) => at(u, z, near)));
  const capTone = axis === 'y' ? toneOf(0, 1, projection) : toneOf(1, 0, projection);

  const edge: string[] = [];
  const crease: string[] = [];
  for (let i = 0; i < count; i++) {
    const [au, az] = outline[i];
    const [bu, bz] = outline[(i + 1) % count];
    // The cut face's own edge: a fold where a side shows beyond it, the outline where none does.
    (seen[i] ? crease : edge).push(pathOf([at(au, az, near), at(bu, bz, near)]));
    if (seen[i]) edge.push(pathOf([at(au, az, far), at(bu, bz, far)]));
    const before = seen[(i + count - 1) % count];
    if (before !== seen[i]) edge.push(pathOf([at(au, az, near), at(au, az, far)]));
    else if (seen[i]) crease.push(pathOf([at(au, az, near), at(au, az, far)]));
  }
  return (
    `<g class="iso-solid"><path class="iso-fill" d="${cap}${faces.map((face) => face.d).join('')}"/>` +
    faces.map(faceSvg).join('') +
    `<path class="iso-shade" data-shade="${capTone}" d="${cap}"/>` +
    `<path class="iso-line iso-crease" data-tone="lo" d="${crease.join('')}"/>` +
    `<path class="iso-line iso-edge" data-tone="${tone}" d="${edge.join('')}"/></g>`
  );
}

/** A flat shape lying on a cut face: no thickness, just the face and its outline. */
export function faceSvgOn(outline: Profile, axis: 'x' | 'y', plane: number, projection: Projection, tone: Tone = 'hi'): string {
  const d = closed(outline.map(([u, z]) => iso(axis === 'y' ? [u, plane, z] : [plane, u, z], projection)));
  const shade = axis === 'y' ? toneOf(0, 1, projection) : toneOf(1, 0, projection);
  return `<g class="iso-solid"><path class="iso-shade" data-shade="${shade}" d="${d}"/><path class="iso-line iso-edge" data-tone="${tone}" d="${d}"/></g>`;
}

/** A rectangle as an outline, for the two functions above. */
export const box = (u0: number, u1: number, z0: number, z1: number): Array<[number, number]> => [
  [u0, z0],
  [u1, z0],
  [u1, z1],
  [u0, z1],
];

/** A line with thickness: the outline of a strip `thick` wide along `line`. */
export function strip(line: ReadonlyArray<readonly [number, number]>, thick: number): Array<[number, number]> {
  const half = thick / 2;
  const left: Array<[number, number]> = [];
  const right: Array<[number, number]> = [];
  for (let i = 0; i < line.length; i++) {
    const before = line[Math.max(i - 1, 0)];
    const after = line[Math.min(i + 1, line.length - 1)];
    const dx = after[0] - before[0];
    const dz = after[1] - before[1];
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    left.push([line[i][0] + nx * half, line[i][1] + nz * half]);
    right.push([line[i][0] - nx * half, line[i][1] - nz * half]);
  }
  return [...left, ...right.reverse()];
}

/**
 * The half of an upright tube's wall that faces the viewer, with no top: drawn after whatever
 * goes down inside the tube, so that it hides the part inside.
 */
export function nearWall(cx: number, cy: number, radius: number, z0: number, z1: number, projection: Projection, steps = 24): SolidPaths {
  const { sinA, cosA } = cameraOf(projection);
  const facing = Math.atan2(sinA, cosA);
  const top: Flat[] = [];
  const bottom: Flat[] = [];
  const shades: string[][] = [[], [], [], []];
  for (let step = 0; step <= steps; step++) {
    const angle = facing - Math.PI / 2 + (step / steps) * Math.PI;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    top.push(iso([x, y, z1], projection));
    bottom.push(iso([x, y, z0], projection));
    if (step > 0) {
      const mid = angle - Math.PI / steps / 2;
      shades[toneOf(Math.cos(mid), Math.sin(mid), projection)].push(
        closed([top[step - 1], top[step], bottom[step], bottom[step - 1]]),
      );
    }
  }
  return {
    fill: closed([...top, ...[...bottom].reverse()]),
    outline: pathOf(bottom) + pathOf([top[0], bottom[0]]) + pathOf([top[steps], bottom[steps]]),
    crease: pathOf(top),
    top: '',
    shades: shades.map((paths) => paths.join('')),
  };
}

/** An upright coil, split into the half behind its middle and the half in front. */
export function coilUp(
  z0: number,
  z1: number,
  cx: number,
  cy: number,
  radius: number,
  turns: number,
  projection: Projection,
  perTurn = 22,
): { back: string; front: string } {
  const { sinA, cosA } = cameraOf(projection);
  const count = Math.max(1, Math.round(turns * perTurn));
  const back: string[] = [];
  const front: string[] = [];
  let run: Flat[] = [];
  let near: boolean | null = null;
  for (let index = 0; index <= count; index++) {
    const share = index / count;
    // Start and end at the side, so both loose ends sit on the coil's own outline.
    const angle = Math.atan2(sinA, cosA) + Math.PI / 2 + share * turns * Math.PI * 2;
    const facing = Math.cos(angle) * cosA + Math.sin(angle) * sinA > 0;
    const flat = iso([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), z0 + (z1 - z0) * share], projection);
    if (near === null) near = facing;
    if (facing !== near) {
      run.push(flat);
      (near ? front : back).push(pathOf(run));
      run = [flat];
      near = facing;
      continue;
    }
    run.push(flat);
  }
  if (run.length > 1) (near ? front : back).push(pathOf(run));
  return { back: back.join(''), front: front.join('') };
}
