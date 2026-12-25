/**
 * Startup timeline for the iOS app, read in the Xcode / Safari web inspector console.
 * index.html starts the 'orrery startup' timer when the page begins to parse (the native splash
 * is already showing by then); each mark below prints the time since that start.
 */
export const STARTUP_TIMER = 'orrery startup';

function isNative(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'capacitor:';
}

export function startupMark(label: string): void {
  if (!isNative() || typeof console === 'undefined') return;
  try {
    console.timeLog(STARTUP_TIMER, label);
  } catch {
    // ignore
  }
}

export function startupEnd(label: string): void {
  if (!isNative() || typeof console === 'undefined') return;
  try {
    console.timeLog(STARTUP_TIMER, label);
    console.timeEnd(STARTUP_TIMER);
  } catch {
    // ignore
  }
}
