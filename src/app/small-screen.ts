/**
 * The site is for a computer: it wants a real keyboard to type on and room to show one. On a
 * phone or a touch tablet the page says so instead of starting (styles/small-screen.css), and the
 * 3D board is never fetched or built.
 */
/** Also read by the build (vite.config.ts), which keeps the 3D code from being fetched early here. */
export const SMALL_SCREEN = '(max-width: 47.99rem), (hover: none) and (pointer: coarse)';

/**
 * True on a phone, a touch tablet or a very narrow window. When true the page is switched to its
 * "open this on a computer" screen. If that later stops (or starts) being so, such as a window
 * dragged wider, the page reloads to begin properly.
 */
export function showSmallScreenInstead(): boolean {
  const query = window.matchMedia(SMALL_SCREEN);
  const small = query.matches;
  query.addEventListener('change', () => location.reload());
  if (!small) return false;

  document.documentElement.dataset.screen = 'small';
  document.querySelector<HTMLElement>('.small-screen')?.removeAttribute('hidden');
  return true;
}
