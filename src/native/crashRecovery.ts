/**
 * When iOS kills the web view the page reloads at the start screen. The app remembers the last view
 * and, if the previous run did not end by going to the background, opens it again.
 */
export const LAST_VIEW_KEY = 'orrery.lastView';
export const RUNNING_KEY = 'orrery.running';

export const REOPENED_KEY = 'orrery.reopened';
export const REPEAT_CRASH_WINDOW_MS = 60_000;

/** The query params that say which view it is; date, speed and camera are left out. */
const VIEW_KEYS = ['voyage', 'stop', 'view', 'scale', 'galaxy', 'landmark', 'bh', 'cw', 'probe', 'system', 'body'];

export function viewIdentity(query: string): string {
  const params = new URLSearchParams(query.split('#')[0]);
  return VIEW_KEYS.filter((key) => params.has(key))
    .map((key) => `${key}=${params.get(key)}`)
    .join('&');
}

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

let sentToDefaultView = false;

/** true when this launch gave up on a view that had crashed again. */
export function wasSentToDefaultView(): boolean {
  return sentToDefaultView;
}

interface Reopened {
  view: string;
  at: number;
}

function readReopened(store: KeyValueStore): Reopened | null {
  try {
    return JSON.parse(store.getItem(REOPENED_KEY) ?? 'null') as Reopened | null;
  } catch {
    return null;
  }
}

/**
 * Called once at launch. Returns the query and hash to open, '' to open the default view, or null to
 * leave the address as it is. The previous run was cut off when it never wrote RUNNING_KEY = '0'.
 * `session` lasts as long as this app launch, across web view reloads.
 */
export function consumeCrashRestore(
  store: KeyValueStore,
  currentSearch: string,
  session?: KeyValueStore,
  now: number = Date.now()
): string | null {
  let restore: string | null = null;
  sentToDefaultView = false;
  try {
    const wasCutOff = store.getItem(RUNNING_KEY) === '1';
    const saved = store.getItem(LAST_VIEW_KEY);
    const reopened = readReopened(store);
    // After a crash the web view reloads the same address, which may be the one recovery wrote.
    const ownQuery = !!reopened && !!currentSearch && viewIdentity(currentSearch) === reopened.view;
    const target = saved || currentSearch;
    if (wasCutOff && target && (!currentSearch || ownQuery)) {
      const view = viewIdentity(target);
      const crashedAgain =
        reopened?.view === view &&
        (session?.getItem(REOPENED_KEY) === view || now - reopened.at <= REPEAT_CRASH_WINDOW_MS);
      if (crashedAgain) {
        sentToDefaultView = true;
        store.setItem(LAST_VIEW_KEY, '');
        restore = '';
      } else {
        restore = target;
        store.setItem(REOPENED_KEY, JSON.stringify({ view, at: now }));
        session?.setItem(REOPENED_KEY, view);
      }
    }
  } catch {
    // Storage blocked: start as normal.
  }
  markRunning(store, true);
  return restore;
}
