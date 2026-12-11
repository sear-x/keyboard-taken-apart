import { buildFigure } from './figure';
import { runSwitch } from './live';

/**
 * "One switch, cut open": puts the drawing into its place on the page and starts it.
 *
 * The section is plain words in index.html; this adds the picture beside them. It needs no 3D,
 * so it is there even where the board cannot be drawn. Returns how to stop it, or null if the
 * page has no such section.
 */
export function mountSwitch(): (() => void) | null {
  const host = document.querySelector<HTMLElement>('.inside-figure');
  if (!host) return null;
  host.innerHTML = buildFigure();
  const svg = host.querySelector<SVGSVGElement>('svg');
  if (!svg) return null;
  host.hidden = false;
  const stop = runSwitch(host, svg, document.querySelector<HTMLElement>('.inside-status'));
  return () => {
    stop();
    host.hidden = true;
    host.innerHTML = '';
  };
}
