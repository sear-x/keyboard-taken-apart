/**
 * The first screen's text as the page scrolls away from it.
 *
 * Left alone, each piece of text rides up the screen with the page and crosses the board on its
 * way: the hint at the bottom travels over the keys, and the line under the title is left floating
 * on its own after the title has gone (M3 review, finding 3). So the text fades instead, early,
 * while it is still where it belongs: the hint over the first tenth of a screen, the title and the
 * line under it together a little later. Scrolling back brings them back the same way.
 *
 * Opacity only, written straight onto each element, and only when it changes. The page still
 * scrolls natively; this reads the position and never sets it.
 */

/** Scroll, in screens, over which each group goes from fully there to gone. */
export const FIRST_SCREEN_FADE = {
  hint: [0, 0.1],
  title: [0.12, 0.38],
} as const;

/** Opacity for a fade window at a scroll position given in screens. */
export function fadeAt(screens: number, [from, to]: readonly [number, number]): number {
  return Math.min(Math.max(1 - (screens - from) / (to - from), 0), 1);
}

export function fadeFirstScreen(): void {
  // The whole foot of the first screen: the line about typing and the colour choices.
  const hint = document.querySelector<HTMLElement>('.hero-foot');
  const title = [...document.querySelectorAll<HTMLElement>('.hero .eyebrow, .hero h1, .hero .hero-note')];
  if (!hint && title.length === 0) return;

  let lastHint = 1;
  let lastTitle = 1;
  let queued = false;

  const apply = (): void => {
    queued = false;
    const screens = window.scrollY / Math.max(window.innerHeight, 1);
    const hintNow = Math.round(fadeAt(screens, FIRST_SCREEN_FADE.hint) * 100) / 100;
    const titleNow = Math.round(fadeAt(screens, FIRST_SCREEN_FADE.title) * 100) / 100;

    if (hint && hintNow !== lastHint) {
      // At the very top the stylesheet is in charge again (it fades the hint in after the opening).
      hint.style.opacity = hintNow === 1 ? '' : String(hintNow);
      // The stylesheet's own fade-in must not lag behind the scroll.
      hint.style.transition = hintNow === 1 ? '' : 'none';
      // Faded out, its controls must not be reachable: not by a click, and not by Tab.
      hint.style.visibility = hintNow === 0 ? 'hidden' : '';
      lastHint = hintNow;
    }
    if (titleNow !== lastTitle) {
      for (const element of title) element.style.opacity = titleNow === 1 ? '' : String(titleNow);
      lastTitle = titleNow;
    }
  };

  const onScroll = (): void => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(apply);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  // A page reloaded part-way down starts scrolled.
  apply();
}
