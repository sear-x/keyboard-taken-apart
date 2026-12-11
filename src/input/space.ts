/**
 * When a press of Space belongs to the on-screen space bar instead of scrolling the page.
 * Plain values, so it can be tested without a browser.
 *
 * The keyboard is on screen the whole way down the page, so Space never scrolls: not on the first
 * screen, not while the board is apart, not on the last screen. Shift+Space (which scrolls up) is
 * held back too, because Shift is often still down from a capital letter. The exceptions are a
 * control that has focus, which Space operates, and Ctrl, Alt and the Windows or Command key,
 * whose combinations with Space belong to the computer.
 */
export function spaceIsForTheBoard(systemKeyHeld: boolean, inAControl: boolean): boolean {
  return !systemKeyHeld && !inAControl;
}
