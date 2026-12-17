# The keyboard, taken apart

An interactive 3D study of a mechanical keyboard in the browser -- built procedurally with Three.js and TypeScript, with no downloaded 3D models, no audio, and no store chrome. Type on it, switch colourways, scroll to separate its eight internal layers, pull any switch out of its socket, and look inside a single switch as its contacts meet.

**Live site:** https://sear-x.github.io/keyboard-taken-apart/

Made for a laptop or desktop: it wants a real keyboard and room to show one. On a phone, a touch tablet or a very narrow window it shows a short "open this on a computer" screen instead, and the 3D board is never downloaded.

![The keyboard, taken apart -- hero view in Chalk and cobalt](docs/hero.webp)

## What is on the page

1. **Opening drawing to solid board**: Opens with a lightweight plain-WebGL line drawing that fills into the full 3D keyboard as soon as the scene finishes building.
2. **Live typing and four colourways**: Press any key on your physical keyboard (or click keys on screen) to see it depress; `Space` always presses the space bar without scrolling the page. Switch between four paper-lit colourways (*Chalk and cobalt*, *Stone and periwinkle*, *Sage and cream*, and *Rose and oxblood*) with a synchronized wave across the keycaps and room.
3. **Eight layers, top to bottom**: Scroll to separate the board into keycaps, linear switches, metal plate, plate foam, thin switch foam, hot-swap PCB, case foam, and a hollowed aluminium case -- each with its own leader line and plain-English caption.
4. **Every switch pulls out**: Press or click any key (or use the button) to lift its keycap and hot-swap switch straight out of the board, then seat it back.
5. **Inside one key**: Scroll further to pull one switch into close-up, separate its six parts (keycap, top housing, stem, coil spring, gold contact leaves, and bottom housing), then turn the housings to glass so you can scroll or hold any key to compress the spring, close the contacts, and type its letter on screen.
6. **Closing screen**: Returns to the assembled board with the colourway switcher and a Credits panel.

| Eight internal layers | Six parts of one switch | Press, and metal meets metal |
| :---: | :---: | :---: |
| ![Eight layers separated with leader lines](docs/layers.webp) | ![Single switch separated into six named parts](docs/switch-parts.webp) | ![Translucent switch housing pressed with contacts closing](docs/switch-press.webp) |

## Run locally

### Windows (one click)

Double-click `preview.bat`. It installs dependencies on first run, builds the production bundle, serves it on `http://127.0.0.1:4173/`, and opens your browser. Close the window to stop the server.

### Command line (Windows, macOS, Linux)

Requires **Node.js 20+**.

```bash
npm ci
npm run build
npm run preview
```

For local development with the folded framing-slider panel (`lil-gui`, stripped from production builds):

```bash
npm run dev
```

To type-check without building:

```bash
npm run typecheck
```

## Architecture and craft

- **100% procedural geometry**: The case, plate, foams, PCB, hot-swap sockets, keycaps, legends, and six-part linear switch are constructed in TypeScript (`src/keyboard/`, `src/inside/`) rather than loaded from multi-megabyte `.glb` files.
- **Two-stage WebGL boot**: `src/main.ts` intentionally avoids importing `three`. It paints the opening outline first, then dynamically imports `src/scene/hero.ts` and builds geometry across animation frames so the first paint stays responsive.
- **Self-hosted typography**: Uses `@fontsource/instrument-serif`, `@fontsource-variable/geist`, and `@fontsource-variable/geist-mono` with zero external font CDNs at runtime.
- **Desktop only, with accessible fallbacks**: Phones and touch tablets get a plain "made for a bigger screen" page (`src/app/small-screen.ts`). On a computer it respects `prefers-reduced-motion`, announces switch contact states via live regions, and degrades to clean readable HTML if WebGL is unavailable.

## Project structure

```text
src/
  main.ts           Small first-paint entry (no three.js import)
  opening/          Plain-WebGL line drawing and fill transition
  scene/            Camera, framing, raycast picking, and section orchestration
  keyboard/         Procedural case, plate, foams, PCB, keycaps, legends, switches
  lighting/         Studio environment, light rig, contact shadow, occlusion pass
  colour/           Four colourways, picker UI, and synchronized room/key wave
  apart/            Eight-layer scroll timeline and leader-line labels
  swap/             Hot-swap pull-out and seating interaction
  inside/           Six-part switch explosion and translucent glass press
  typing/           Key depression physics and hover feedback
  styles/           Design tokens and section stylesheets
```

## Credits and references

- **Hardware proportions**: Modeled from openly licensed aluminium keyboard drawings and build guides (CERN Open Hardware Licence and Creative Commons Attribution) and public linear switch specifications, with no brand names or marks displayed.
- **Libraries & fonts**: [three.js](https://threejs.org/) (MIT), Instrument Serif, Geist, and Geist Mono (SIL Open Font License).
- **Visual & interaction references**: [oryzo.ai](https://oryzo.ai/), [igloo.inc](https://www.igloo.inc/), [lusion.co](https://lusion.co/), [ciechanow.ski](https://ciechanow.ski/internal-combustion-engine/), [metalab.com](https://www.metalab.com/), [synchronized.studio](https://synchronized.studio/), [joshpuckett.me](https://joshpuckett.me/), [gather.be-of-dao.com](https://gather.be-of-dao.com/), [unseen.co](https://unseen.co/), and [aristidebenoist.com](https://aristidebenoist.com/).

## License

[MIT](LICENSE)
