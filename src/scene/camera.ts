import { PerspectiveCamera } from 'three';
import { LENS, type SolvedView } from './view';

export function createCamera(): PerspectiveCamera {
  return new PerspectiveCamera(LENS.fov, 1, LENS.near, LENS.far);
}

/** Set the three.js camera from a view solved in scene/view.ts. */
export function applyView(camera: PerspectiveCamera, view: SolvedView): void {
  camera.aspect = view.aspect;
  camera.updateProjectionMatrix();
  // Shifting the lens, as a view camera does: the picture moves down without changing its angle.
  camera.projectionMatrix.elements[8] = -2 * view.shiftRight;
  camera.projectionMatrix.elements[9] = 2 * view.shiftDown;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

  camera.position.set(view.position[0], view.position[1], view.position[2]);
  camera.lookAt(view.target[0], view.target[1], view.target[2]);
  camera.updateMatrixWorld();
}
