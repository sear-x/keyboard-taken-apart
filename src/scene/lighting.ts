import { DirectionalLight, MathUtils, Mesh, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { Quality } from '../app/quality';
import type { LightAngle, Settings } from '../tuning/settings';
import { createStudioEnvironment } from './studio';

export interface Lighting {
  /** Set everything that changes over the scroll move. `t` is 0 at the start, 1 at the end. */
  apply(settings: Settings, t: number): void;
}

/** How far the main light stands from the board, in millimetres. Only its shadow cares. */
const KEY_DISTANCE = 900;

/**
 * New lighting for the board: the studio environment does the soft, broad light and every
 * reflection in the metal; one main light gives direction and the real shadows between the keys.
 */
export function createLighting(renderer: WebGLRenderer, scene: Scene, board: Object3D, reach: number, quality: Quality): Lighting {
  scene.environment = createStudioEnvironment(renderer);

  // Very slightly warm, against the cool strip in the studio behind.
  const key = new DirectionalLight(0xfff4e6, 1);
  scene.add(key, key.target);

  if (quality.keyShadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    // The board with room for its shadow to fall beside it, and no wider: a tight frame is a sharp shadow.
    const frame = key.shadow.camera;
    frame.left = -reach;
    frame.right = reach;
    frame.top = reach;
    frame.bottom = -reach;
    frame.near = KEY_DISTANCE - reach * 1.5;
    frame.far = KEY_DISTANCE + reach * 1.5;
    frame.updateProjectionMatrix();
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.35;
    key.shadow.radius = 3;
    board.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
  }

  const place = (from: LightAngle, to: LightAngle, t: number): void => {
    const elevation = MathUtils.degToRad(MathUtils.lerp(from.elevation, to.elevation, t));
    const azimuth = MathUtils.degToRad(MathUtils.lerp(from.azimuth, to.azimuth, t));
    key.position.set(
      KEY_DISTANCE * Math.cos(elevation) * Math.sin(azimuth),
      KEY_DISTANCE * Math.sin(elevation),
      KEY_DISTANCE * Math.cos(elevation) * Math.cos(azimuth),
    );
  };

  return {
    apply(settings, t) {
      const light = settings.light;
      place(light.keyStart, light.keyEnd, t);
      key.intensity = light.keyIntensity;
      key.shadow.intensity = light.shadow;
      scene.environmentIntensity = light.studioIntensity;
      scene.environmentRotation.y = MathUtils.degToRad(MathUtils.lerp(light.studioTurnStart, light.studioTurnEnd, t));
      renderer.toneMappingExposure = settings.look.exposure;
    },
  };
}
