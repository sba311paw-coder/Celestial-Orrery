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
