import { CASE } from '../keyboard/dimensions';
import { BOARD_POSE, CASE_HALF } from '../keyboard/shape';
import { isPortrait, type SolvedView } from '../scene/view';
import { LAYER_COUNT, LINE_COUNT } from './timeline';

export interface Labels {
  /**
   * True when the lines share one place and show one at a time: on a tall screen, and on any
   * screen where the column of eight would not fit (large text, a short window).
   */
  readonly stacked: boolean;
  /**
   * Put each line beside its layer and set how visible it is. `lifts` is each layer's lift in
   * millimetres (top first); `opacities` has one more entry, for the case. `past` is how many
   * pixels the pinned block has scrolled up since it let go: the lines are moved back down by as
   * much, so they stay beside their layers on the screen while the page carries on.
   */
  update(
    view: SolvedView,
    width: number,
    height: number,
    lifts: readonly number[],
    opacities: readonly number[],
    headingOpacity: number,
    past: number,
  ): void;
  dispose(): void;
}

/**
 * Height of each line's layer in the plate's frame, at rest: roughly the middle of what you see
 * of it. Keycaps, switches, plate, plate foam, thin foam, circuit board, case foam, then the case.
 */
const ANCHOR_Y = [11, 2.5, -0.75, -3, -4.75, -5.8, -8.2, CASE.topAbovePlate - 17] as const;

/** Pixels between a layer's edge and its text. */
const GAP = 22;
/**
 * In the column each line has a leader: a thin line from beside its name to its layer. It starts
 * this far right of the text and this far below its top (level with the name); apart.css draws it
 * from the same two numbers.
 */
const LEAD = { fromX: 6, fromY: 7 } as const;
/** Smallest space between two lines' boxes, so they never overlap; a line fades in over the last `FIT_FADE` pixels of the room it needs. */
const BETWEEN = 4;
const FIT_FADE = 14;
/**
 * The column of eight lines runs beside the stack, which takes up about this share of the screen's
 * height. A column taller than that would run off the bottom of the pinned screen, where it cannot
 * be scrolled to (M3 review, finding 5).
 */
const COLUMN_SHARE = 0.62;
/** A mark is this far left of its layer's end, pixels. */
const MARK_GAP = 6;
const MARK_WIDTH = 12;
/** A line in the column keeps this share of the page's side margin clear to its left, and fades in over this many pixels as the room arrives. */
const ROOM_SHARE = 0.4;
const ROOM_FADE = 40;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

const COS = Math.cos(BOARD_POSE.angle);
const SIN = Math.sin(BOARD_POSE.angle);

/**
 * The text lines are ordinary page text. Here each one is tied to its layer: the layer's position
 * is projected to the screen with the same camera numbers the scene is drawn with.
 *
 * In a column (a wide screen with room) each line sits to the left of its layer, level with it, by
 * a transform; a line has no motion of its own, it goes where its layer goes.
 *
 * Stacked (a tall screen, or no room for the column) all the lines share one place, set by the
 * stylesheet, and show one at a time (see timeline.ts). The words are then far from the part, so
 * a small mark in the accent colour sits at the end of the layer being described, and the same
 * mark sits beside its name.
 */
export function createLabels(list: HTMLElement, heading: HTMLElement | null, onChange: () => void): Labels {
  const root = document.documentElement;
  const pin = list.parentElement ?? list;
  const lines = Array.from(list.children).slice(0, LINE_COUNT) as HTMLElement[];
  const marks = lines.map(() => {
    const mark = document.createElement('span');
    mark.className = 'apart-mark';
    mark.setAttribute('aria-hidden', 'true');
    pin.appendChild(mark);
    return mark;
  });
  const heights = lines.map(() => 0);
  const widths = lines.map(() => 0);
  let gutter = 0;
  const xs = lines.map(() => 0);
  const ys = lines.map(() => 0);
  const endX = lines.map(() => 0);
  const endY = lines.map(() => 0);
  const lastLead = lines.map(() => '');
  const lastTransform = lines.map(() => '');
  const lastMark = lines.map(() => '');
  const lastOpacity = lines.map(() => -1);
  const lastMarkOpacity = lines.map(() => -1);
  let lastHeading = -1;
  let stacked = false;

  /**
   * Re-read the sizes of the lines and decide between the column and the stack. Runs when the
   * layout changes, never inside a frame.
   */
  const measure = (): void => {
    const width = pin.offsetWidth;
    const height = pin.offsetHeight;
    // Sizes are read in the column's layout, whichever is showing, so the answer does not depend
    // on the question.
    root.dataset.apartLines = 'column';
    let total = BETWEEN * (LINE_COUNT - 1);
    lines.forEach((line, i) => {
      heights[i] = line.offsetHeight;
      widths[i] = line.offsetWidth;
      total += heights[i];
    });
    stacked = isPortrait(width / Math.max(height, 1)) || total > height * COLUMN_SHARE;
    gutter = Number.parseFloat(getComputedStyle(pin).paddingLeft) || 16;
    root.dataset.apartLines = stacked ? 'one' : 'column';
    lastTransform.fill('');
    lastLead.fill('');
    lastMark.fill('');
    lastOpacity.fill(-1);
    lastMarkOpacity.fill(-1);
    onChange();
  };

  const observer = new ResizeObserver(measure);
  observer.observe(pin);
  for (const line of lines) observer.observe(line);
  measure();

  /** Screen position, in CSS pixels, of a point in the plate's frame. Returns x; y goes to `screenY`. */
  let screenY = 0;
  const project = (view: SolvedView, width: number, height: number, x: number, y: number, z: number): number => {
    // Plate frame to world (see keyboard/shape.ts, boardToWorld).
    const wy = y * COS - z * SIN + BOARD_POSE.lift;
    const wz = y * SIN + z * COS;
    const m = view.viewProjection;
    const w = m[3] * x + m[7] * wy + m[11] * wz + m[15];
    screenY = (0.5 - (0.5 * (m[1] * x + m[5] * wy + m[9] * wz + m[13])) / w) * height;
    return (0.5 + (0.5 * (m[0] * x + m[4] * wy + m[8] * wz + m[12])) / w) * width;
  };

  return {
    get stacked() {
      return stacked;
    },
    update(view, width, height, lifts, opacities, headingOpacity, past) {
      if (lines.length < LINE_COUNT) return;

      const shown = Math.round(headingOpacity * 100) / 100;
      if (heading && shown !== lastHeading) {
        heading.style.opacity = String(shown);
        lastHeading = shown;
      }

      for (let i = 0; i < LINE_COUNT; i += 1) {
        const y = ANCHOR_Y[i] + (i < LAYER_COUNT ? lifts[i] : 0);
        // The layer's left end (whichever of its two corners reaches further left), and the
        // middle of that end.
        const front = project(view, width, height, -CASE_HALF.width, y, CASE_HALF.depth);
        const frontY = screenY;
        const back = project(view, width, height, -CASE_HALF.width, y, -CASE_HALF.depth);
        xs[i] = Math.min(front, back);
        ys[i] = (frontY + screenY) / 2 + past;
        // The middle of the layer's left edge: where its line's leader ends.
        endX[i] = (front + back) / 2;
        endY[i] = ys[i];
      }
      if (!stacked) {
        // One column: every line ends at the same place, just left of the leftmost layer, with
        // its name level with its own layer. So every leader is level too, none crosses another,
        // and the lines are as evenly spaced as the layers are.
        let column = Infinity;
        for (let i = 0; i < LINE_COUNT; i += 1) column = Math.min(column, xs[i]);
        for (let i = 0; i < LINE_COUNT; i += 1) {
          xs[i] = column - GAP;
          ys[i] -= LEAD.fromY;
        }
      }

      for (let i = 0; i < LINE_COUNT; i += 1) {
        // Beside the stack a line needs its own width clear to the left of its layer. While the
        // camera is still close there is not that much room: the line waits, and arrives as the
        // room does, instead of showing with its first words cut off by the edge of the screen
        // (M4 round, item 11).
        let room = stacked ? 1 : clamp01((xs[i] - widths[i] - gutter * ROOM_SHARE) / ROOM_FADE + 1);
        if (!stacked) {
          // A line is never moved out of the way of another. It waits until the layers either
          // side of its own have opened far enough for it to fit, and then it is simply there.
          const above = i > 0 ? ys[i] - ys[i - 1] - heights[i - 1] : Infinity;
          const below = i < LINE_COUNT - 1 ? ys[i + 1] - ys[i] - heights[i] : Infinity;
          room *= clamp01((Math.min(above, below) - BETWEEN) / FIT_FADE + 1);
        }
        // Stacked, the mark sits at the end of its layer. When that end is off the screen there is
        // nothing for it to point at, and it is not shown (M4 round, item 10).
        const markOn = stacked && xs[i] - MARK_GAP - MARK_WIDTH >= 2 && xs[i] < width;
        const opacity = Math.round(opacities[i] * room * 100) / 100;
        if (opacity !== lastOpacity[i]) {
          lines[i].style.opacity = String(opacity);
          // Lets the stylesheet time arriving and leaving differently when stacked (apart.css).
          lines[i].toggleAttribute('data-shown', opacity > 0.5);
          lastOpacity[i] = opacity;
        }
        const markOpacity = markOn ? opacity : 0;
        if (markOpacity !== lastMarkOpacity[i]) {
          marks[i].style.opacity = String(markOpacity);
          marks[i].toggleAttribute('data-shown', markOpacity > 0.5);
          lastMarkOpacity[i] = markOpacity;
        }
        // A line nobody can see is not moved.
        if (opacity === 0) continue;
        const x = Math.round(xs[i] * 10) / 10;
        const y = Math.round(ys[i] * 10) / 10;
        if (stacked) {
          // The stylesheet places the line; the mark goes to the layer.
          const mark = `translate3d(${x - MARK_GAP - MARK_WIDTH}px, ${y}px, 0)`;
          if (mark !== lastMark[i]) {
            marks[i].style.transform = mark;
            lastMark[i] = mark;
          }
        }
        // In the column the line's right edge is the anchor.
        const transform = stacked ? '' : `translate3d(${x}px, ${y}px, 0) translateX(-100%)`;
        if (transform !== lastTransform[i]) {
          lines[i].style.transform = transform;
          lastTransform[i] = transform;
        }
        if (!stacked) {
          // The leader: from beside the line's name to its layer, wherever the line was pushed to.
          const dx = Math.round(endX[i] - (xs[i] + LEAD.fromX));
          const dy = Math.round(endY[i] - (ys[i] + LEAD.fromY));
          const lead = `${dx},${dy}`;
          if (lead !== lastLead[i]) {
            const style = lines[i].style;
            style.setProperty('--lead-dx', `${dx}px`);
            style.setProperty('--lead-dy', `${dy}px`);
            style.setProperty('--lead-len', `${Math.hypot(dx, dy).toFixed(1)}px`);
            style.setProperty('--lead-turn', `${Math.atan2(dy, dx).toFixed(4)}rad`);
            lastLead[i] = lead;
          }
        }
      }
    },
    dispose() {
      observer.disconnect();
      for (const mark of marks) mark.remove();
      delete root.dataset.apartLines;
    },
  };
}
