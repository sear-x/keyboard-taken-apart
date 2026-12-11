import { Group, Mesh, type Object3D, type WebGLRenderer } from 'three';
import type { Quality } from '../app/quality';
import { createCaseGeometry } from './case';
import { createCaseInterior } from './case-interior';
import { createCaseFoam, createPlateFoam, thinSheetSteps } from './foam';
import { createKeycaps, type Keycaps } from './keycaps';
import { createLegendAtlas, type LegendAtlas } from './legends';
import {
  createCapMaterial,
  createCapUniforms,
  createMetalMaterial,
  type CapUniforms,
} from './materials';
import { circuitBoardSteps } from './pcb';
import { createPlate } from './plate';
import { BOARD_HEIGHT, BOARD_POSE } from './shape';
import type { SwitchLookName } from './switch-looks';
import { createSwitches, type Switches } from './switches';

export interface KeyboardOptions {
  /** Keycap colours by group, and the case's colour. */
  colours: { alpha: number; mod: number; accent: number; case: number };
  brass: 'satin' | 'mirror';
  /** Which switch's colours the switches wear (switch-looks.ts). */
  switchLook: SwitchLookName;
  /** The keycaps' plastic: today's, or the review page's softer one (materials.ts). */
  capLook?: 'standard' | 'soft';
}

export interface Keyboard {
  /** Stands on the desk plane y = 0, tilted at the typing angle, centred on the origin. */
  root: Group;
  /** The plate's own frame: keys travel along its -y. */
  board: Group;
  keycaps: Keycaps;
  switches: Switches;
  /**
   * The seven parts that lift out of the case, top first: keycaps, switches, plate, plate foam,
   * the thin foam sheet, circuit board, case foam. Each is one object, moved as a whole along the
   * board's +y (apart/layers.ts).
   * Empty until `attachInner` has been called. Always the same array.
   */
  readonly layers: Object3D[];
  /**
   * Builds the parts nobody can see while the board is together: the three foams, the circuit
   * board and what is fixed inside the case. They are left out of the start-up build so the opening does not pay for them. Several
   * short steps, to be run in order with a pause between, so no one of them holds the page for
   * long. A step that finishes a part returns it (the others return null); the part is not yet in
   * the board: nothing draws it, so its shaders and pictures can be prepared in the background first.
   */
  readonly innerSteps: ReadonlyArray<() => Object3D | null>;
  /** Put the built inner parts into the board. Call once, after every step has run. */
  attachInner(): void;
  /** How much of the keycaps' baked shade lies on the plate, 1..0 (see plate.ts). */
  plateShade: { value: number };
  capUniforms: CapUniforms;
  /** The case's colour right now, for parts built later that must match it. Set by colour/recolour.ts. */
  caseColour: number;
  /** What is fixed inside the case, once built: it is the case's colour and changes with it. */
  readonly interior: Object3D | null;
  legends: LegendAtlas;
  /**
   * The parts on show from the start, in the order to draw them for the first time: each group's
   * first drawing sends its shapes to the graphics card, and sending them all in one frame was a
   * stall (scene/hero.ts).
   */
  readonly warmOrder: ReadonlyArray<readonly Object3D[]>;
  /** Outer size seen from above, for framing and the contact shadow. */
  halfWidth: number;
  halfDepth: number;
  /** Highest point above the desk, roughly: the back row's cap tops. */
  height: number;
}

/**
 * Builds the board. `pause` is awaited between the pieces (case, plate and switches, legends,
 * keycaps), so a frame can be drawn in between while the opening's drawing is moving.
 */
export async function createKeyboard(
  renderer: WebGLRenderer,
  quality: Quality,
  options: KeyboardOptions,
  pause: () => Promise<void>,
): Promise<Keyboard> {
  const root = new Group();
  root.name = 'keyboard';
  const board = new Group();
  board.name = 'board';
  root.add(board);

  const shell = createCaseGeometry();
  // Tilted to the typing angle and lifted so the underside rests on y = 0 (see shape.ts).
  board.rotation.x = BOARD_POSE.angle;
  board.position.y = BOARD_POSE.lift;

  const colour = options.colours.case;
  const blasted = createMetalMaterial({ colour, roughness: 0.6, grain: 0.9, occlusion: true, well: true, tint: true, name: 'case blasted' });
  const polished = createMetalMaterial({ colour, roughness: 0.2, grain: 0, occlusion: true, well: true, tint: true, name: 'case chamfer' });
  const shellGroup = new Group();
  shellGroup.name = 'case';
  shellGroup.add(new Mesh(shell.blasted, blasted), new Mesh(shell.polished, polished), new Mesh(shell.underside, blasted));

  // Real brass is a pale, greyish gold. The satin finish carries fine straight tool lines.
  const brass = createMetalMaterial({
    // Paler and less green than before: against this grey room the old colour read as olive.
    colour: 0xd9bd86,
    roughness: options.brass === 'mirror' ? 0.06 : 0.3,
    grain: 0,
    occlusion: false,
    machined: options.brass === 'mirror' ? 0 : 0.22,
    name: `brass weight ${options.brass}`,
  });
  shellGroup.add(new Mesh(shell.weight, brass));
  board.add(shellGroup);
  performance.mark('build:case');
  await pause();

  const plate = createPlate();
  board.add(plate.mesh);
  performance.mark('build:plate');
  await pause();

  const switches = createSwitches(options.switchLook);
  board.add(switches.group);
  performance.mark('build:plate-switches');
  await pause();

  const legends = createLegendAtlas(renderer, quality.legendAtlasSize);
  const capUniforms = createCapUniforms();
  capUniforms.uLegends.value = legends.texture;
  performance.mark('build:legends');
  await pause();

  const capMaterial = createCapMaterial(capUniforms, options.capLook);
  const keycaps = createKeycaps(capMaterial, legends.cells, options.colours);
  board.add(keycaps.group);

  const layers: Object3D[] = [];
  /** Plate foam, thin sheet, circuit board, case foam, then what is fixed to the case. */
  const inner: Object3D[] = [];
  const build = (make: () => Object3D | null) => () => {
    const part = make();
    if (part) inner.push(part);
    return part;
  };

  const keyboard: Keyboard = {
    root,
    board,
    keycaps,
    switches,
    layers,
    caseColour: colour,
    get interior() {
      return inner[4] ?? null;
    },
    innerSteps: [
      build(createPlateFoam),
      ...thinSheetSteps().map(build),
      ...circuitBoardSteps().map(build),
      build(createCaseFoam),
      build(() => createCaseInterior(keyboard.caseColour)),
    ],
    attachInner() {
      if (inner.length < 5 || layers.length > 0) return;
      board.add(...inner);
      // The last one built is fixed to the case and stays put.
      layers.push(keycaps.group, switches.group, plate.mesh, ...inner.slice(0, 4));
    },
    plateShade: plate.shade,
    capUniforms,
    legends,
    halfWidth: shell.halfWidth,
    halfDepth: shell.halfDepth,
    height: BOARD_HEIGHT,
    warmOrder: [[shellGroup], [plate.mesh, switches.group], [keycaps.group]],
  };
  return keyboard;
}
