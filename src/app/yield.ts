/**
 * Let the browser draw a frame before carrying on. Heavy start-up work is cut into pieces with
 * this between them, so the opening's drawing keeps moving while the solid board is being built.
 *
 * Waits for the next frame and then for the task after it. If the tab is hidden, frames stop, so
 * a short timer takes over.
 */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    requestAnimationFrame(() => setTimeout(finish, 0));
    setTimeout(finish, 100);
  });
}

/** For review capture, where nothing may depend on real time: carry straight on. */
export function noPause(): Promise<void> {
  return Promise.resolve();
}
