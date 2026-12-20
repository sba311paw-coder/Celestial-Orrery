export interface LazyFeature<T> {
  load: () => Promise<T>;
  peek: () => T | null;
  isLoaded: () => boolean;
}

/**
 * Wraps an asynchronous dynamic feature loader so concurrent callers share a
 * single in-flight promise, the resolved value is cached for instant reuse via
 * `peek()`, and failed attempts reset cleanly so subsequent calls retry.
 */
export function lazyFeature<T>(loader: () => Promise<T>): LazyFeature<T> {
  let loaded = false;
  let cached: T | null = null;
  let inFlight: Promise<T> | null = null;

  const load = (): Promise<T> => {
    if (loaded) {
      return Promise.resolve(cached as T);
    }
    if (inFlight) {
      return inFlight;
    }

    let rawPromise: Promise<T>;
    try {
      rawPromise = Promise.resolve(loader());
    } catch (err) {
      inFlight = null;
      return Promise.reject(err);
    }

    inFlight = rawPromise.then(
      (value) => {
        cached = value;
        loaded = true;
        inFlight = null;
        return value;
      },
      (err) => {
        inFlight = null;
        throw err;
      }
    );

    return inFlight;
  };

  return {
    load,
    peek: () => (loaded ? cached : null),
    isLoaded: () => loaded,
  };
}

/** Runs a task strictly after two animation frames and browser idle (never blocks start-up). */
export function scheduleAfterFirstFrameIdle(task: () => void, timeoutMs = 1500): () => void {
  const g = globalThis as typeof globalThis & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  let off = false, r1 = 0, r2 = 0, id = 0, ric = false;
  const run = () => {
    if (off) return;
    if (typeof g.requestIdleCallback === 'function') {
      ric = true;
      id = g.requestIdleCallback(() => { id = 0; if (!off) task(); }, { timeout: timeoutMs });
    } else {
      id = setTimeout(() => { id = 0; if (!off) task(); }, Math.min(250, timeoutMs)) as unknown as number;
    }
  };
  if (typeof g.requestAnimationFrame === 'function') {
    r1 = g.requestAnimationFrame(() => {
      r1 = 0;
      if (!off) r2 = g.requestAnimationFrame(() => { r2 = 0; run(); });
    });
  } else run();
  return () => {
    off = true;
    if (r1) g.cancelAnimationFrame?.(r1);
    if (r2) g.cancelAnimationFrame?.(r2);
    if (id) ric ? g.cancelIdleCallback?.(id) : clearTimeout(id);
  };
}

