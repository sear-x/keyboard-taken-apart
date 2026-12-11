/**
 * When a press of Space belongs to the on-screen space bar instead of scrolling the page
 * (DECISIONS.md D-089). Plain numbers, so it can be tested without a browser.
 */

/** The first screen counts as in view until the page has scrolled this share of a screen. */
const FIRST_SCREEN = 0.5;

/** True if this Space press goes to the on-screen space bar instead of scrolling the page. */
export function spaceIsForTheBoard(scrollY: number, screenHeight: number, modified: boolean, inAControl: boolean): boolean {
  return !modified && !inAControl && scrollY < screenHeight * FIRST_SCREEN;
}
