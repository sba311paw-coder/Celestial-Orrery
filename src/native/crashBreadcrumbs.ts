/**
 * Crash breadcrumbs for the iOS app. A WebContent crash gives no JavaScript error, so each step of
 * selecting a body writes one short line to localStorage first. After a crash reload the last lines
 * are printed to the console, which Xcode shows. Nothing is written on the website.
 */
import { isNativeApp } from './viewEvent';
import type { KeyValueStore } from './crashRecovery';

export const CRUMBS_KEY = 'orrery.crumbs';
export const MAX_CRUMBS = 40;
/** Heartbeats come every 5 s; only the newest few are kept so they do not push model lines out. */
export const MAX_HEARTBEAT_CRUMBS = 3;
export const CRUMBS_PRINTED_AFTER_CRASH = 20;

export type CrumbValue = string | number | boolean | null;
export type Crumb = { t: string; step: string } & Record<string, CrumbValue>;

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/** 17:42:05.120 */
export function formatCrumbTime(now: Date): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
}

export function readCrumbs(store: KeyValueStore): Crumb[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(CRUMBS_KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as Crumb[]) : [];
  } catch {
    return [];
  }
}

export function appendCrumb(
  store: KeyValueStore,
  step: string,
  fields: Record<string, CrumbValue> = {},
  now: Date = new Date()
): Crumb {
  const entry: Crumb = { t: formatCrumbTime(now), step, ...fields };
  try {
    let all = readCrumbs(store);
    all.push(entry);
    if (step === 'heartbeat') {
      let extra = all.filter((c) => c.step === 'heartbeat').length - MAX_HEARTBEAT_CRUMBS;
      if (extra > 0) all = all.filter((c) => c.step !== 'heartbeat' || extra-- <= 0);
    }
    store.setItem(CRUMBS_KEY, JSON.stringify(all.slice(-MAX_CRUMBS)));
  } catch {
    // Storage full or blocked: breadcrumbs are best effort.
  }
  return entry;
}

/** The last n entries as one JSON line each, oldest first. */
export function lastCrumbLines(store: KeyValueStore, n = CRUMBS_PRINTED_AFTER_CRASH): string[] {
  return readCrumbs(store)
    .slice(-n)
    .map((c) => JSON.stringify(c));
}

export function printCrumbsAfterCrash(
  store: KeyValueStore,
  log: (line: string) => void = (line) => console.log(line),
  n = CRUMBS_PRINTED_AFTER_CRASH
): number {
  const lines = lastCrumbLines(store, n);
  if (lines.length === 0) return 0;
  // Every line carries the same word, so filtering the Xcode log for it shows them all
  log(`[breadcrumb] [CelestialOrrery] previous run was cut off; last ${lines.length} breadcrumbs:`);
  lines.forEach((line) => log(`[breadcrumb] ${line}`));
  return lines.length;
}

/** Writes one breadcrumb. Does nothing outside the iOS app. */
export function crumb(step: string, fields: Record<string, CrumbValue> = {}): void {
  if (typeof window === 'undefined' || !isNativeApp()) return;
  try {
    appendCrumb(window.localStorage, step, fields);
  } catch {
    // ignore
  }
}

/** WebGL context loss does not bubble, so the listeners are on the capture phase of the window. */
export function installCrashLogging(win: Window, store: KeyValueStore = win.localStorage): void {
  const write = (step: string, fields: Record<string, CrumbValue> = {}): void => {
    const entry = appendCrumb(store, step, fields);
    console.warn(`[CelestialOrrery] ${JSON.stringify(entry)}`);
  };
  win.addEventListener('webglcontextlost', () => write('webgl-context-lost'), true);
  win.addEventListener('webglcontextrestored', () => write('webgl-context-restored'), true);
  win.addEventListener('error', (event) => {
    const e = event as ErrorEvent;
    write('window-error', {
      message: String(e.message ?? '').slice(0, 160),
      line: typeof e.lineno === 'number' ? e.lineno : null,
    });
  });
  win.addEventListener('unhandledrejection', (event) => {
    const reason = (event as PromiseRejectionEvent).reason;
    write('unhandled-rejection', { message: String(reason?.message ?? reason).slice(0, 160) });
  });
}
