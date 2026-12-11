import { CanvasTexture, Group, Mesh, MeshStandardMaterial, NoColorSpace, SRGBColorSpace, type BufferGeometry } from 'three';
import { addFill } from '../opening/fill';
import { block, createPartMetal, createPartPlastic, merge, PART_COLOURS, post } from './blocks';
import { blockerNotch, blockNotches } from './cutouts';
import { CASE_FOAM, PCB, PLATE, UNIT } from './dimensions';
import { postScrews, stabiliserParts } from './hardware';
import { KEYS } from './layout';
import { createSheetGeometry, notchedOutline } from './sheet';

const SCALE = 4; // pixels per millimetre

/** Where the cable from the USB board plugs in, underneath: over the cable opening in the case foam. */
export const PLUG = { x: (CASE_FOAM.cable.stem[0] + CASE_FOAM.cable.stem[2]) / 2, z: -24, width: 7, depth: 4.2, height: 3 } as const;

function sheet(hx: number, hz: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(hx * 2 * SCALE);
  canvas.height = Math.ceil(hz * 2 * SCALE);
  const ctx = canvas.getContext('2d')!;
  // Draw in millimetres from the board's centre.
  ctx.setTransform(SCALE, 0, 0, SCALE, hx * SCALE, hz * SCALE);
  return { canvas, ctx };
}

function disc(ctx: CanvasRenderingContext2D, x: number, z: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, z, radius, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The board's printed face, drawn from the key layout: under every switch a hole for its centre
 * post, two for its pegs, and two gold-ringed holes for its legs; a diode beside it; and the
 * rows and columns of thin tracks that say which switch closed.
 *
 * Two pictures: the colours, and which parts are bare metal (the gold) and how shiny each part is.
 */
function drawBoard(hx: number, hz: number): { colour: CanvasTexture; surface: CanvasTexture } {
  const colour = sheet(hx, hz);
  const surface = sheet(hx, hz);
  const c = colour.ctx;
  const s = surface.ctx;

  // Matte black solder mask. In the surface picture green is roughness and blue is metalness.
  c.fillStyle = '#0e1730';
  c.fillRect(-hx, -hz, hx * 2, hz * 2);
  s.fillStyle = 'rgb(0,200,0)';
  s.fillRect(-hx, -hz, hx * 2, hz * 2);

  // Tracks: copper under the mask shows as a slightly paler, slightly glossier line.
  c.strokeStyle = '#1c2a55';
  s.strokeStyle = 'rgb(0,165,0)';
  for (const ctx of [c, s]) {
    ctx.lineWidth = 0.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }
  const track = (points: Array<[number, number]>) => {
    for (const ctx of [c, s]) {
      ctx.beginPath();
      points.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(x, z) : ctx.lineTo(x, z)));
      ctx.stroke();
    }
  };
  const [legA, legB] = PCB.pins;
  for (const key of KEYS) {
    const rowLine = key.cz - UNIT / 2 + 0.9;
    const columnLine = key.cx + 8.6;
    // One leg to the row's line along the back of the key, the other through a diode to the column's.
    track([[key.cx + legB[0], key.cz + legB[1]], [key.cx + legB[0], rowLine]]);
    track([[key.cx - UNIT * key.w * 0.5, rowLine], [key.cx + UNIT * key.w * 0.5, rowLine]]);
    track([[key.cx + legA[0], key.cz + legA[1]], [key.cx + legA[0], key.cz + 6.4], [columnLine - 2.2, key.cz + 6.4]]);
    track([[columnLine, key.cz + 6.4], [columnLine, key.cz + UNIT / 2]]);
  }
  // A bundle of tracks running along the back edge to where the cable plugs in underneath.
  for (let i = 0; i < 5; i += 1) {
    const z = -hz + 1.2 + i * 0.7;
    track([[-hx + 4 + i * 3, z], [PLUG.x - 3 + i * 0.7, z], [PLUG.x - 3 + i * 0.7, -hz + 6]]);
  }

  for (const key of KEYS) {
    // Diode: a small dark part with a tinned pad at each end.
    c.fillStyle = '#9a9c9b';
    s.fillStyle = 'rgb(0,90,255)';
    for (const ctx of [c, s]) ctx.fillRect(key.cx + 4.6, key.cz + 5.8, 3.6, 1.2);
    c.fillStyle = '#060707';
    s.fillStyle = 'rgb(0,120,0)';
    for (const ctx of [c, s]) ctx.fillRect(key.cx + 5.3, key.cz + 5.7, 2.2, 1.4);

    // Gold rings round the two leg holes.
    c.fillStyle = '#d2ab5c';
    s.fillStyle = 'rgb(0,85,255)';
    for (const [x, z] of PCB.pins) for (const ctx of [c, s]) disc(ctx, key.cx + x, key.cz + z, 1.35);

    // The holes themselves.
    c.fillStyle = '#030303';
    s.fillStyle = 'rgb(0,255,0)';
    for (const ctx of [c, s]) {
      disc(ctx, key.cx, key.cz, 2);
      for (const [x, z] of PCB.pegs) disc(ctx, key.cx + x, key.cz + z, 0.9);
      for (const [x, z] of PCB.pins) disc(ctx, key.cx + x, key.cz + z, 0.6);
    }
  }

  // Tinned rings where the four small screws to the plate go, and the two larger holes over the posts.
  c.fillStyle = '#a9abaa';
  s.fillStyle = 'rgb(0,90,255)';
  for (const ctx of [c, s]) {
    for (const [x, z] of PLATE.standoffs) disc(ctx, x, z, 2.3);
    for (const [x, z] of PLATE.posts) disc(ctx, x, z, 3.2);
  }
  c.fillStyle = '#030303';
  s.fillStyle = 'rgb(0,255,0)';
  for (const ctx of [c, s]) for (const [x, z] of PLATE.posts) disc(ctx, x, z, 1.6);

  const colourTexture = new CanvasTexture(colour.canvas);
  colourTexture.colorSpace = SRGBColorSpace;
  colourTexture.anisotropy = 8;
  const surfaceTexture = new CanvasTexture(surface.canvas);
  surfaceTexture.colorSpace = NoColorSpace;
  surfaceTexture.anisotropy = 8;
  return { colour: colourTexture, surface: surfaceTexture };
}

/**
 * Everything fixed to the board, as two merged shapes: the plastic parts and the metal ones.
 *
 * On top: the stabilisers (on this board they screw to the circuit board, not the plate; see
 * hardware.ts), the four brass standoffs the plate is screwed to, and the two large screws into
 * the case's posts. Underneath: a hot-swap socket for every switch,
 * and the plug for the cable from the USB board.
 */
function createFittings(): { plastic: BufferGeometry; metal: BufferGeometry } {
  const top = -PLATE.toPcb;
  const under = top - PCB.thickness;
  const plastic: BufferGeometry[] = [];
  const metal: BufferGeometry[] = [];

  // A socket is two offset blocks, one round each leg, with a soldered tab at each outer end.
  const { height } = PCB.socket;
  const [legA, legB] = PCB.pins;
  for (const key of KEYS) {
    const y = under - height;
    plastic.push(
      block(6.2, height, 4.5, key.cx + legA[0], y, key.cz + legA[1], PART_COLOURS.blackPlastic),
      block(6.4, height, 4.5, key.cx + legB[0], y, key.cz + legB[1], PART_COLOURS.blackPlastic),
    );
    metal.push(
      block(1.8, 0.4, 2.2, key.cx + legA[0] - 4, under - 0.4, key.cz + legA[1], PART_COLOURS.steel),
      block(1.8, 0.4, 2.2, key.cx + legB[0] + 4.1, under - 0.4, key.cz + legB[1], PART_COLOURS.steel),
    );
  }
  plastic.push(block(PLUG.width, PLUG.height, PLUG.depth, PLUG.x, under - PLUG.height, PLUG.z, PART_COLOURS.cream));

  for (const parts of [stabiliserParts(top, under), postScrews(top, under)]) {
    plastic.push(...parts.plastic);
    metal.push(...parts.metal);
  }

  for (const [x, z] of PLATE.standoffs) {
    metal.push(post(1.7, PLATE.toPcb - PLATE.thickness, x, top, z, PART_COLOURS.brass, 6));
  }
  return { plastic: merge(plastic), metal: merge(metal) };
}

/**
 * The circuit board: a matte black sheet, 1.6 mm thick, lying 5 mm under the plate, with its
 * fittings. Its top surface is at y = -PLATE.toPcb in the plate's frame. The outline is not
 * published; it is drawn a millimetre inside the plate's.
 *
 * Built in three short steps, to run in order with a pause between (M4 round, item 15): its
 * printed surface, its fittings, then the sheet itself. The last returns the finished board.
 */
export function circuitBoardSteps(): Array<() => Group | null> {
  const hx = PCB.halfWidth;
  const hz = PCB.halfDepth;
  let pictures: ReturnType<typeof drawBoard>;
  let fittings: ReturnType<typeof createFittings>;

  return [
    () => {
      pictures = drawBoard(hx, hz);
      return null;
    },
    () => {
      fittings = createFittings();
      return null;
    },
    () => {
      const group = new Group();
      group.name = 'circuit board';
      const { colour, surface } = pictures;
      const material = new MeshStandardMaterial({
        map: colour,
        roughnessMap: surface,
        metalnessMap: surface,
        roughness: 1,
        metalness: 1,
      });
      material.onBeforeCompile = (shader) => addFill(shader);
      material.customProgramCacheKey = () => 'kb-pcb';
      const blocks = blockNotches(hz);
      const outline = notchedOutline({ hx, hz, cornerRadius: 1, back: blocks.back, front: [blockerNotch(hz), ...blocks.front] });
      const board = new Mesh(createSheetGeometry(outline, [], PCB.thickness, hx, hz), material);
      board.position.y = -PLATE.toPcb;
      board.name = 'circuit board sheet';

      const plastic = new Mesh(fittings.plastic, createPartPlastic('board plastic parts', 0.5));
      plastic.name = 'sockets, stabilisers and plug';
      const metal = new Mesh(fittings.metal, createPartMetal('board metal parts', 0.35));
      metal.name = 'socket tabs, stabiliser wires and standoffs';

      group.add(board, plastic, metal);
      return group;
    },
  ];
}
