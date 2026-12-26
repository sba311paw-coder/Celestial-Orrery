/**
 * When iOS kills the web view the page reloads at the start screen. The app remembers the last view
 * and, if the previous run did not end by going to the background, opens it again.
 */
export const LAST_VIEW_KEY = 'orrery.lastView';
export const RUNNING_KEY = 'orrery.running';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The part of a share link that the app needs: its query and hash. */
export function viewKeyFromShareUrl(shareUrl: string): string {
  try {
    const { search, hash } = new URL(shareUrl);
    return `${search}${hash}`;
  } catch {
    return '';
  }
}

export function saveLastView(store: KeyValueStore, shareUrl: string): void {
  try {
    store.setItem(LAST_VIEW_KEY, viewKeyFromShareUrl(shareUrl));
  } catch {
    // Storage full or blocked: the app simply starts at the overview.
  }
}

let reloadedAfterCrash = false;

/** main.tsx records at launch that iOS ended the previous run (read before consumeCrashRestore). */
export function setReloadedAfterCrash(value: boolean): void {
  reloadedAfterCrash = value;
}

/** true for the whole run that follows a crash: body photos load one at a time, focused body first. */
export function wasReloadedAfterCrash(): boolean {
  return reloadedAfterCrash;
}

/** true while the page is in front; false once it goes to the background. */
export function markRunning(store: KeyValueStore, running: boolean): void {
  try {
    store.setItem(RUNNING_KEY, running ? '1' : '0');
  } catch {
    // ignore
  }
}

/** true when the previous run never wrote RUNNING_KEY = '0', so iOS ended it. Read before consumeCrashRestore. */
export function previousRunWasCutOff(store: KeyValueStore): boolean {
  try {
    return store.getItem(RUNNING_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Called once at launch. Returns the query and hash to reopen, or null for a normal launch.
 * The previous run was cut off when it never wrote RUNNING_KEY = '0'.
 */
export function consumeCrashRestore(store: KeyValueStore, currentSearch: string): string | null {
  let restore: string | null = null;
  try {
    const wasCutOff = store.getItem(RUNNING_KEY) === '1';
    const saved = store.getItem(LAST_VIEW_KEY);
    if (wasCutOff && !currentSearch && saved) restore = saved;
  } catch {
    restore = null;
  }
  markRunning(store, true);
  return restore;
}
