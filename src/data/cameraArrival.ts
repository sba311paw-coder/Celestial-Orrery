/** Lets a queued command wait for the camera to finish its move. */
let waiting: (() => void) | null = null;

/** The 3D view calls this when a camera move ends. */
export function cameraArrived(): void {
  waiting?.();
}

/**
 * Calls `then` once, when the camera arrives, or after `fallbackMs` if it never says so.
 * Returns the way to stop waiting.
 */
export function afterCameraMove(then: () => void, fallbackMs: number): () => void {
  const stop = () => {
    clearTimeout(timer);
    if (waiting === done) waiting = null;
  };
  const done = () => {
    stop();
    then();
  };
  const timer = setTimeout(done, fallbackMs);
  waiting = done;
  return stop;
}
