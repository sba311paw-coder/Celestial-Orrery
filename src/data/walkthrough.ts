/** First-visit walkthrough: its words, the "seen" flag, and when it may appear. */

export const WALKTHROUGH_SEEN_KEY = 'orrery.walkthroughSeen.v1';

type SeenStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function hasSeenWalkthrough(storage?: SeenStorage): boolean {
  try {
    return (storage ?? window.localStorage).getItem(WALKTHROUGH_SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

export function markWalkthroughSeen(storage?: SeenStorage): void {
  try {
    (storage ?? window.localStorage).setItem(WALKTHROUGH_SEEN_KEY, '1');
  } catch {
    // Blocked or full storage: the walkthrough shows again next visit.
  }
}

/** Calls back once the boot loader has gone, and never after a failed start. Returns a cleanup. */
export function whenBootLoaderHidden(doc: Document, callback: () => void): () => void {
  const isHidden = (): boolean => {
    const loader = doc.getElementById('boot-loader');
    if (!loader) return true;
    return loader.classList.contains('is-hidden') && loader.getAttribute('data-boot-state') !== 'error';
  };
  const win = doc.defaultView;
  if (isHidden() || !win) {
    callback();
    return () => {};
  }
  let done = false;
  const observer = new win.MutationObserver(() => {
    if (done || !isHidden()) return;
    done = true;
    observer.disconnect();
    callback();
  });
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true });
  return () => observer.disconnect();
}

/** A lazy screen that cannot be fetched (offline) gets a fallback, not the app's error screen. */
export const loadOrFallBack = <T>(load: () => Promise<T>, fallback: T): Promise<T> =>
  load().catch(() => fallback);

/** The button that opens the menu: "Menu" on phones, "Tools" on iPad and desktop. */
export const menuButtonName = (isPhone: boolean): string => (isPhone ? 'Menu' : 'Tools');

export interface WalkthroughStep {
  title: string;
  body: string;
}

export function getWalkthroughSteps(isPhone: boolean): WalkthroughStep[] {
  return [
    {
      title: 'Welcome to the Orrery',
      body: 'This is a live 3D model of the Solar System and beyond. It opens on today’s date, and time is moving.',
    },
    {
      title: 'Move around',
      body: 'Drag to turn the view. Pinch (or scroll) to zoom. Tap any planet or probe to open its card.',
    },
    {
      title: 'The bottom bar',
      body: isPhone
        ? 'Pause stops time. The clock button sets the speed. Go to flies to a planet. Events shows what is coming. More has View, Layers, and Look.'
        : 'The strip at the bottom has Pause and coming events. Show Controls opens Go to (fly to a planet), Time (speed), View and Layers.',
    },
    {
      title: 'The top bar',
      body: isPhone
        ? 'The magnifying glass is Search. Menu has Help & Support. Voice, Screenshot and Share are in Menu, or in the top bar on a sideways phone.'
        : 'Type in Search to find a place. Voice, Screenshot and Share are in the top bar or in Tools. Help & Support is in Tools.',
    },
    {
      title: 'You are ready',
      body: `You can watch this again from ${menuButtonName(isPhone)} > Replay walkthrough.`,
    },
  ];
}
