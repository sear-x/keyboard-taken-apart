import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, type WebGLRenderer } from 'three';
import { capTopArea } from './keycap-geometry';
import { KEYS, type PlacedKey } from './layout';

/**
 * Every legend drawn once into one texture (DECISIONS.md D-025). Each key owns a rectangle the
 * shape of its top face; the keycap shader samples it only on the top.
 */
export interface LegendAtlas {
  texture: CanvasTexture;
  /** Per key: u0, v0, uSize, vSize of its rectangle. */
  cells: Float32Array;
  /** Draws the legends. Needs the legend font to be loaded. */
  draw(): void;
  /** False until the legends have been drawn (the font was late). */
  drawn: boolean;
}

export const LEGEND_FONT = 'Geist Variable';
export const LEGEND_WEIGHT = 600;
/** What to hand `document.fonts.load` / `.check` to ask for the legend face. */
export const LEGEND_FONT_QUERY = `${LEGEND_WEIGHT} 32px ${LEGEND_FONT}`;
/**
 * Empty pixels round every key's rectangle. Seen small, the texture is read from shrunken copies in
 * which neighbours blur into each other; this keeps a neighbour's legend out of reach.
 */
const PADDING = 16;

/**
 * Sizes in millimetres on the cap, laid out as on a real Cherry-profile set (checked against the
 * reference photo of one from straight above, references/photos/12; owner's testing after M4,
 * item 3):
 *  - a letter sits in the upper left of the top face with clear plastic round it, and every
 *    letter starts on the same left margin, as words do. (They were once centred on a shared
 *    line instead; a wide M or W then stood further left than its neighbours and the row looked
 *    out of line.)
 *  - two stacked signs start on that margin too, one above the other;
 *  - a word on a wide key starts at the left and sits half-way down the top face;
 *  - an arrow sits in the middle of its key.
 */
const TYPE = {
  /** The margin letters and signs start on, from the left edge of the top face. */
  left: 2.4,
  marginTop: 2.2,
  letter: 4.1,
  stackedUpper: 3.1,
  stackedLower: 3.3,
  stackedGap: 1.7,
  stackedTop: 1.9,
  // Words on the grey keys were hard to read at the main view (M2 review, finding 3).
  word: 3.05,
  wordLeft: 2.1,
  arrow: 4.4,
  /** Geist's capital height as a fraction of its font size. */
  capRatio: 0.71,
} as const;

interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Shelf packing: fill rows left to right. Returns the cells and the pixels-per-millimetre used. */
function pack(size: number): { cells: Cell[]; scale: number } {
  // Largest scale at which everything fits. Tried from generous to tight.
  for (let scale = Math.floor(size / 100); scale >= 4; scale -= 1) {
    const cells: Cell[] = [];
    let x = 0;
    let y = 0;
    let shelf = 0;
    let fits = true;
    for (const key of KEYS) {
      const area = capTopArea(key.w);
      const w = Math.ceil(area.halfWidth * 2 * scale) + PADDING * 2;
      const h = Math.ceil(area.halfDepth * 2 * scale) + PADDING * 2;
      if (x + w > size) {
        x = 0;
        y += shelf;
        shelf = 0;
      }
      if (y + h > size) {
        fits = false;
        break;
      }
      cells.push({ x: x + PADDING, y: y + PADDING, w: w - PADDING * 2, h: h - PADDING * 2 });
      x += w;
      shelf = Math.max(shelf, h);
    }
    if (fits) return { cells, scale };
  }
  throw new Error('Legend atlas too small for the layout');
}

function drawArrow(ctx: CanvasRenderingContext2D, glyph: string, x: number, y: number, size: number): void {
  const turns: Record<string, number> = { '↑': 0, '→': 1, '↓': 2, '←': 3 };
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate(((turns[glyph] ?? 0) * Math.PI) / 2);
  const s = size / 2;
  ctx.lineWidth = size * 0.13;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(0, s * 0.95);
  ctx.lineTo(0, -s * 0.8);
  ctx.moveTo(-s * 0.62, -s * 0.22);
  ctx.lineTo(0, -s * 0.86);
  ctx.lineTo(s * 0.62, -s * 0.22);
  ctx.stroke();
  ctx.restore();
}

function drawKey(ctx: CanvasRenderingContext2D, key: PlacedKey, cell: Cell, scale: number): void {
  const margin = cell.x + TYPE.left * scale;
  const font = (capHeight: number): void => {
    ctx.font = `${LEGEND_WEIGHT} ${(capHeight / TYPE.capRatio) * scale}px ${LEGEND_FONT}, 'Segoe UI', Arial, sans-serif`;
  };
  /** One sign, the left edge of its ink on the shared margin, its capital line `y` below the cell's top. */
  const sign = (value: string, capHeight: number, y: number): void => {
    font(capHeight);
    // Placed by the ink it actually has, not by the letter's box: an M and an I start on the same line.
    const ink = ctx.measureText(value);
    // Baseline sits one capital height below the top of the line.
    ctx.fillText(value, margin + ink.actualBoundingBoxLeft, cell.y + (y + capHeight) * scale);
  };

  if (Array.isArray(key.legend)) {
    sign(key.legend[0], TYPE.stackedUpper, TYPE.stackedTop);
    sign(key.legend[1], TYPE.stackedLower, TYPE.stackedTop + TYPE.stackedUpper + TYPE.stackedGap);
  } else if (/^[←-↓]$/.test(key.legend)) {
    const size = TYPE.arrow * scale;
    drawArrow(ctx, key.legend, cell.x + (cell.w - size) / 2, cell.y + (cell.h - size) / 2, size);
  } else if (key.legend.length === 1) {
    sign(key.legend, TYPE.letter, TYPE.marginTop);
  } else if (key.legend.length > 0) {
    // A word too long for its key (PgUp on a single-width key) is set a little smaller, never cut off.
    let size = TYPE.word;
    font(size);
    const room = cell.w - 2 * TYPE.wordLeft * scale;
    const wide = ctx.measureText(key.legend).width;
    if (wide > room) {
      size *= room / wide;
      font(size);
    }
    ctx.fillText(key.legend, cell.x + TYPE.wordLeft * scale, cell.y + cell.h / 2 + (size * scale) / 2);
  }
}

export function createLegendAtlas(renderer: WebGLRenderer, size: number): LegendAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const { cells, scale } = pack(size);

  const uv = new Float32Array(KEYS.length * 4);
  cells.forEach((cell, i) => {
    uv[i * 4] = cell.x / size;
    uv[i * 4 + 1] = 1 - (cell.y + cell.h) / size; // the texture is flipped vertically on upload
    uv[i * 4 + 2] = cell.w / size;
    uv[i * 4 + 3] = cell.h / size;
  });

  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const draw = () => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    KEYS.forEach((key, i) => drawKey(ctx, key, cells[i], scale));
    texture.needsUpdate = true;
    atlas.drawn = true;
  };
  const atlas: LegendAtlas = { texture, cells: uv, draw, drawn: false };
  // Drawn once, when the legend face is in. It is asked for at the very start of the page, so it
  // is normally here already; if not, the caller draws when it arrives (blank caps until then).
  if (document.fonts.check(LEGEND_FONT_QUERY)) draw();

  return atlas;
}
