import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Settings, View } from '../tuning/settings';

export interface CameraMove {
  /** Put the camera where it belongs `t` of the way through the move (0 start, 1 end). */
  apply(settings: Settings, t: number, aspect: number): void;
}

/**
 * The one scroll move: the camera travels from the start view to the end view on an arc round the
 * board, always aimed at it. Both views are described as angles and a distance (settings.ts), and
 * everything between is a blend of those, so the path is an orbit and never cuts through the board.
 */
export function createCameraMove(camera: PerspectiveCamera, halfWidth: number, halfDepth: number): CameraMove {
  const aim = new Vector3();
  const blend = (key: keyof View, settings: Settings, t: number): number => MathUtils.lerp(settings.start[key], settings.end[key], t);

  /** How far back the camera must stand for the board, seen from above, to just fill the screen. */
  const fillDistance = (fov: number, aspect: number): number => {
    const halfHeightAngle = Math.tan(MathUtils.degToRad(fov) / 2);
    return Math.max(halfWidth / (halfHeightAngle * aspect), halfDepth / halfHeightAngle);
  };

  return {
    apply(settings, t, aspect) {
      const fov = blend('fov', settings, t);
      // Just short of straight down: exactly overhead the camera has no "up" to hold on to.
      const elevation = MathUtils.degToRad(Math.min(blend('elevation', settings, t), 89.7));
      const azimuth = MathUtils.degToRad(blend('azimuth', settings, t));
      const distance = blend('distance', settings, t) * fillDistance(fov, aspect);

      aim.set(blend('aimX', settings, t), blend('aimY', settings, t), blend('aimZ', settings, t));
      camera.position.set(
        aim.x + distance * Math.cos(elevation) * Math.sin(azimuth),
        aim.y + distance * Math.sin(elevation),
        aim.z + distance * Math.cos(elevation) * Math.cos(azimuth),
      );
      camera.lookAt(aim);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
