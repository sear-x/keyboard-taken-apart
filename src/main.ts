import '@fontsource/barlow/600.css';
import './style.css';
import { getQuality } from './app/quality';
import { COLOURWAYS, DEFAULT_COLOURWAY } from './keyboard/colourways';
import { createKeyboard } from './keyboard/keyboard';
import { LEGEND_FONT_QUERY } from './keyboard/legends';
import { DEFAULT_SWITCH_LOOK } from './keyboard/switch-looks';
import { createCameraMove } from './scene/camera-move';
import { createFloor } from './scene/floor';
import { createLighting } from './scene/lighting';
import { createStage } from './scene/stage';
import { createScroll } from './scroll/scroll';
import { createPanel } from './tuning/panel';
import { SETTINGS } from './tuning/settings';

/** Eases out of the start and into the end; `amount` 0 leaves `t` as it is. */
function eased(t: number, amount: number): number {
  const smooth = t * t * t * (t * (t * 6 - 15) + 10);
  return t + (smooth - t) * amount;
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
  const quality = getQuality();
  const stage = createStage(canvas, quality);

  // The key legends are drawn with this face, so it must be here before the board is built.
  await document.fonts.load(LEGEND_FONT_QUERY).catch(() => undefined);

  const keyboard = await createKeyboard(
    stage.renderer,
    quality,
    { colours: COLOURWAYS[DEFAULT_COLOURWAY], brass: 'satin', switchLook: DEFAULT_SWITCH_LOOK },
    () => Promise.resolve(),
  );
  if (!keyboard.legends.drawn) keyboard.legends.draw();
  keyboard.keycaps.commit();
  stage.scene.add(keyboard.root);

  const floor = createFloor(keyboard.halfWidth, keyboard.halfDepth, quality.contactShadowSize);
  stage.scene.add(floor.group);

  const reach = Math.hypot(keyboard.halfWidth, keyboard.halfDepth) + 90;
  const lighting = createLighting(stage.renderer, stage.scene, keyboard.root, reach, quality);
  const move = createCameraMove(stage.camera, keyboard.halfWidth, keyboard.halfDepth);
  const scroll = createScroll();

  const applySettings = (): void => {
    document.documentElement.style.setProperty('--screens', String(SETTINGS.scroll.screens));
    scroll.setCatchUp(SETTINGS.scroll.catchUp);
    scroll.remeasure();
    floor.setContact(SETTINGS.light.contact);
    stage.invalidate();
  };
  applySettings();
  createPanel(SETTINGS, applySettings);

  let shown = -1;
  let first = true;
  stage.run((milliseconds) => {
    scroll.update(milliseconds);
    const progress = scroll.progress();
    const moved = Math.abs(progress - shown) > 1e-5;
    shown = progress;
    // Cheap, so done every frame: a slider or a resize then shows at once.
    const t = eased(progress, SETTINGS.scroll.ease);
    move.apply(SETTINGS, t, stage.aspect());
    lighting.apply(SETTINGS, t);
    if (first) {
      first = false;
      canvas.classList.add('ready');
    }
    return moved;
  });
}

void start();
