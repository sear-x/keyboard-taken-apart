import GUI from 'lil-gui';
import type { LightAngle, Settings, View } from './settings';

/**
 * The live slider panel (top right, starts folded). Every slider changes the picture at once, so
 * timing, camera and light are tuned while watching, not by guessing numbers. "Copy numbers" puts
 * the current values on the clipboard, to be pasted back as the new defaults in settings.ts.
 */
export function createPanel(settings: Settings, onChange: () => void): void {
  const gui = new GUI({ title: 'Tuning' });

  const view = (name: string, target: View): void => {
    const folder = gui.addFolder(name).close();
    folder.add(target, 'elevation', 2, 90, 0.5).name('height angle');
    folder.add(target, 'azimuth', -180, 180, 0.5).name('walk round');
    folder.add(target, 'distance', 0.3, 3, 0.01);
    folder.add(target, 'fov', 10, 60, 0.5).name('lens angle');
    folder.add(target, 'aimX', -150, 150, 1).name('aim sideways');
    folder.add(target, 'aimY', -50, 150, 1).name('aim height');
    folder.add(target, 'aimZ', -100, 100, 1).name('aim front-back');
  };
  const angle = (folder: GUI, name: string, target: LightAngle): void => {
    folder.add(target, 'elevation', 5, 90, 1).name(`${name} height`);
    folder.add(target, 'azimuth', -180, 180, 1).name(`${name} round`);
  };

  const scroll = gui.addFolder('Scroll');
  scroll.add(settings.scroll, 'screens', 1.5, 8, 0.25).name('page length');
  scroll.add(settings.scroll, 'catchUp', 0.02, 0.3, 0.005).name('catch-up');
  scroll.add(settings.scroll, 'ease', 0, 1, 0.05);

  view('View at the top', settings.start);
  view('View at the bottom', settings.end);

  const light = gui.addFolder('Light').close();
  light.add(settings.light, 'keyIntensity', 0, 8, 0.05).name('main light');
  angle(light, 'top:', settings.light.keyStart);
  angle(light, 'bottom:', settings.light.keyEnd);
  light.add(settings.light, 'shadow', 0, 1, 0.01).name('shadow depth');
  light.add(settings.light, 'studioIntensity', 0, 3, 0.02).name('studio light');
  light.add(settings.light, 'studioTurnStart', -180, 180, 1).name('studio turn, top');
  light.add(settings.light, 'studioTurnEnd', -180, 180, 1).name('studio turn, bottom');
  light.add(settings.light, 'contact', 0, 1, 0.01).name('floor shadow');
  light.add(settings.look, 'exposure', 0.3, 2.5, 0.01);

  gui.add({ copy: () => void navigator.clipboard.writeText(JSON.stringify(settings, null, 2)) }, 'copy').name('Copy numbers');

  gui.onChange(onChange);
  gui.close();
}
