import { FRAMING } from '../scene/view';

/**
 * The framing sliders: where the board sits on the first and last screens, tuned while watching.
 *
 * Dev server only (`npm run dev`); the real site never loads this file or the slider library. The
 * panel starts folded in the corner. Drag a slider, watch the board, and when it is right copy the
 * numbers into FRAMING in src/scene/view.ts.
 */
export async function openFramingPanel(redraw: () => void): Promise<void> {
  const { GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Framing (dev only)' });
  for (const [screen, shapes] of Object.entries(FRAMING)) {
    for (const [shape, frame] of Object.entries(shapes)) {
      const folder = gui.addFolder(`${screen}, ${shape} screen`);
      folder.add(frame.fill, '0', 0.3, 1, 0.01).name('width used').onChange(redraw);
      folder.add(frame.fill, '1', 0.3, 1, 0.01).name('height used').onChange(redraw);
      folder.add(frame, 'shiftDown', -0.2, 0.3, 0.005).name('move down').onChange(redraw);
      folder.add(frame, 'shiftRight', -0.3, 0.3, 0.005).name('move right').onChange(redraw);
      folder.close();
    }
  }
  gui.close();
}
