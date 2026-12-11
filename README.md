# Keyboard site

A one-page site about a mechanical keyboard: one object, lit like a product photograph, where
scrolling moves it. Working rules are in `CLAUDE.md`.

## See it

Double-click `preview.bat`. It builds the site and opens it in your normal browser.

## What is on the page now

- The keyboard alone on a dark floor, seen from straight above.
- One scroll move: the camera comes down and round to a low three-quarter view while the main
  light travels from behind the board to the front-left.
- A **Tuning** panel, top right, folded. Its sliders change the picture at once. "Copy numbers"
  copies the current values; paste them to Claude to make them the defaults.

Nothing else yet: no words, no opening animation, no colour choice, no typing, no taking apart.

## Current choices

- **Keyboard model**: copied unchanged from the old project (`src/keyboard`, plus
  `src/app/quality.ts` and `src/opening/fill.ts`, which the model needs). Cream and navy keys,
  mid-grey case.
- **Lighting** (new): a studio made in code, nothing downloaded: a large soft box overhead, a
  thin bright strip behind, side lights and a pale floor for the case walls to mirror. One main
  light adds direction and real shadows between the keys. A soft shadow sits under the board.
- **Scroll**: smoothed with Lenis. The page is three screens tall.
- **Colour handling**: neutral tone mapping, so the keycaps keep their own colours.
- **Tools**: Vite, TypeScript, three.js, lil-gui for the panel.

## Where things are

- `src/tuning/settings.ts` — every tunable number, with plain descriptions.
- `src/scene/` — the stage, the studio light, the floor, the lights, the camera move.
- `src/scroll/` — smoothed scroll position.
- `src/main.ts` — puts it together.
