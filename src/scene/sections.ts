import type { Clock } from '../app/clock';
import { mixPose, solveView, type Pose, type SolvedView, type Subject } from './view';

/**
 * A section of the page that has something to show on the canvas (M3 review, finding 15;
 * DECISIONS.md D-106). The page is a list of these, top to bottom. Each one:
 *  - reads where the page is and moves its own state forward (`step`),
 *  - says where it wants the camera and how much of the camera is its own (`stops`),
 *  - updates what it draws (`update`), and
 *  - lets go of the page when it is thrown away (`dispose`).
 * A section never sets the camera or the main light itself: it states a claim, and the scene
 * blends the claims down the page (here for the camera, lighting/light-rig.ts for the light).
 */
export interface Section {
  readonly name: string;
  /**
   * Called once per frame, before the camera is solved. `free` is false while the opening is still
   * running: nothing further down the page may move until the board is solid.
   */
  step(clock: Clock, free: boolean, aspect: number): void;
  /** Where this section wants the camera: one stop or several, in order. The same objects every frame. */
  readonly stops: readonly CameraStop[];
  /** Update what is drawn, for the solved view. Returns true while anything is still moving. */
  update(clock: Clock, view: SolvedView): boolean;
  dispose(): void;
}

/** One section's claim on the camera. */
export interface CameraStop {
  pose: Pose;
  /** What the pose frames when its distance is 'fit'. */
  subject: Subject;
  /** 0: the camera is still wholly with the sections above. 1: it is wholly here. */
  share: number;
}

const scratch: Pose[] = [];
const blank = (): Pose => ({ yaw: 0, pitch: 0, target: [0, 0, 0], distance: 1, fill: [1, 1], shiftDown: 0, shiftRight: 0 });

/**
 * The camera for this frame: start from `base` and let each stop, in page order, take its share.
 * With one stop this is exactly the blend the pull-apart always used; with more, the camera is
 * handed on down the page.
 */
export function solveStops(
  base: Pose,
  baseSubject: Subject,
  stops: readonly CameraStop[],
  aspect: number,
  out: SolvedView,
): SolvedView {
  let pose = base;
  let subject = baseSubject;
  for (let i = 0; i < stops.length; i += 1) {
    const stop = stops[i];
    if (stop.share <= 0) continue;
    if (stop.share < 1) {
      scratch[i] ??= blank();
      pose = mixPose(pose, subject, stop.pose, stop.subject, stop.share, aspect, scratch[i]);
    } else {
      pose = stop.pose;
    }
    subject = stop.subject;
  }
  return solveView(pose, aspect, subject, out);
}
