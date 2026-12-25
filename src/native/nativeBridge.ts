/**
 * All native-app behaviour lives here. src/main.tsx imports this file only when
 * Capacitor.isNativePlatform() is true, so none of it runs on the website.
 */
import { Browser } from '@capacitor/browser';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Network } from '@capacitor/network';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { PUBLIC_SITE_URL, type OrreryViewDetail } from './viewEvent';
import { markRunning, saveLastView } from './crashRecovery';
import { crumb } from './crashBreadcrumbs';
import { setRenderPaused } from './renderPause';
import { startupMark } from '../utils/startupTimeline';

export { PUBLIC_SITE_URL };

export interface NativeBridgeDeps {
  win: Window & typeof globalThis;
  doc: Document;
  haptics: Pick<typeof Haptics, 'impact'>;
  share: Pick<typeof Share, 'share'>;
  splash: Pick<typeof SplashScreen, 'hide'>;
  statusBar: Pick<typeof StatusBar, 'setStyle'>;
  network: Pick<typeof Network, 'getStatus'>;
  browser: Pick<typeof Browser, 'open'> & Partial<Pick<typeof Browser, 'addListener'>>;
}

function defaultDeps(): NativeBridgeDeps {
  return {
    win: window,
    doc: document,
    haptics: Haptics,
    share: Share,
    splash: SplashScreen,
    statusBar: StatusBar,
    network: Network,
    browser: Browser,
  };
}

/** Rewrites an in-app (capacitor://localhost) view URL to the public website. */
export function toPublicShareUrl(current: string): string {
  const { search, hash } = new URL(current);
  return `${PUBLIC_SITE_URL}/${search}${hash}`;
}

/** Plugin calls are cosmetic or user-cancellable, so a rejection is not an error. */
const ignore = (): void => {};

const PILL_STYLE: Partial<CSSStyleDeclaration> = {
  border: '1px solid rgba(100,116,139,0.6)',
  borderRadius: '10px',
  background: 'rgba(10,15,28,0.94)',
  color: '#e2e8f0',
  font: '500 13px system-ui, -apple-system, sans-serif',
  padding: '9px 14px',
};

function makeButton(doc: Document, label: string, onClick: () => void): HTMLButtonElement {
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = label;
  Object.assign(button.style, PILL_STYLE);
  button.addEventListener('click', onClick);
  return button;
}

export function initNativeBridge(deps: NativeBridgeDeps = defaultDeps()): void {
  const { win, doc } = deps;

  deps.statusBar.setStyle({ style: Style.Dark }).catch(ignore);
  hideSplashAfterFirstFrame(deps);

  // Current view and selection, published by App.tsx.
  let view: OrreryViewDetail | undefined = win.__orreryView;
  win.addEventListener('orrery:view', (event) => {
    const next = (event as CustomEvent<OrreryViewDetail>).detail;
    const picked =
      view !== undefined &&
      ((next.planetId !== null && next.planetId !== view.planetId) ||
        (next.craftId !== null && next.craftId !== view.craftId));
    view = next;
    if (picked) crumb('focus-change', { body: next.planetId, craft: next.craftId });
    saveLastView(win.localStorage, next.shareUrl);
    if (picked) {
      crumb('haptics', { body: next.planetId, craft: next.craftId });
      deps.haptics.impact({ style: ImpactStyle.Light }).catch(ignore);
    }
  });

  // The in-app Safari view covers the web view, so the render loop stops until it closes.
  deps.browser.addListener?.('browserFinished', () => setRenderPaused(false, win))?.catch?.(ignore);
  const openInApp = (url: string): void => {
    setRenderPaused(true, win);
    deps.browser.open({ url }).catch(() => setRenderPaused(false, win));
  };

  // A page that is still marked running at the next launch was cut off by iOS (see main.tsx).
  const syncRunning = (): void => markRunning(win.localStorage, doc.visibilityState !== 'hidden');
  doc.addEventListener('visibilitychange', syncRunning);
  win.addEventListener('pagehide', () => markRunning(win.localStorage, false));

  // WebXR does not run inside WKWebView, so VR opens the website instead.
  win.__orreryOpenVr = () => openInApp(PUBLIC_SITE_URL);

  doc.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as
        | HTMLAnchorElement
        | null;
      if (!link || !/^https?:/i.test(link.href)) return;
      event.preventDefault();
      openInApp(link.href);
    },
    true
  );

  // Called by the top bar Share button (App.tsx handleShareButton).
  win.__orreryShare = () => {
    const url = toPublicShareUrl(view?.shareUrl ?? win.location.href);
    deps.share.share({ title: 'Celestial Orrery', url }).catch(ignore);
  };

  watchDownloads(deps, () => view?.shareUrl);
}

/** The boot loader is hidden by the renderer when the first frame is drawn. */
function hideSplashAfterFirstFrame({ win, doc, splash }: NativeBridgeDeps): void {
  const isDrawn = (): boolean => {
    const loader = doc.getElementById('boot-loader');
    // A failed boot also has to reveal the page, which shows the error text.
    return (
      !loader ||
      loader.classList.contains('is-hidden') ||
      loader.getAttribute('data-boot-state') === 'error'
    );
  };
  const hide = (): void => {
    startupMark('native splash hidden');
    splash.hide().catch(ignore);
  };
  if (isDrawn()) {
    hide();
    return;
  }
  const observer = new win.MutationObserver(() => {
    if (!isDrawn()) return;
    observer.disconnect();
    hide();
  });
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true });
}

/**
 * Watches remote fetches and images (textures and models load through both)
 * and shows the offline message when one fails with no connection.
 */
function watchDownloads(deps: NativeBridgeDeps, currentView: () => string | undefined): void {
  const { win, doc, network } = deps;
  let notice: HTMLElement | null = null;

  const isConnected = async (): Promise<boolean> => (await network.getStatus()).connected;

  const retry = async (status: HTMLElement): Promise<void> => {
    if (!(await isConnected())) {
      status.textContent = 'Still offline. Some maps and data could not download.';
      return;
    }
    // Reloading is the one way to clear every loader's cached failure.
    const { search, hash } = new URL(currentView() ?? win.location.href);
    const here = new URL(win.location.href);
    win.location.replace(`${here.protocol}//${here.host}/${search}${hash}`);
  };

  const showNotice = (): void => {
    if (notice) return;
    const box = doc.createElement('div');
    box.setAttribute('role', 'alert');
    Object.assign(box.style, PILL_STYLE, {
      position: 'fixed',
      top: 'calc(env(safe-area-inset-top, 0px) + 8px)',
      left: '50%',
      transform: 'translateX(-50%)',
      width: 'max-content',
      maxWidth: 'calc(100vw - 24px)',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      zIndex: '200',
    });
    const status = doc.createElement('span');
    status.textContent = 'No connection. Some maps and data could not download.';
    const dismiss = makeButton(doc, '✕', () => {
      box.remove();
      notice = null;
    });
    dismiss.setAttribute('aria-label', 'Dismiss');
    box.append(status, makeButton(doc, 'Retry', () => void retry(status).catch(ignore)), dismiss);
    doc.body.append(box);
    notice = box;
  };

  const onFailure = (url: string): void => {
    let target: URL;
    try {
      target = new URL(url, win.location.href);
    } catch {
      return;
    }
    // Bundled files never need the network; the health probe is not a download.
    if (!/^https?:$/.test(target.protocol) || target.pathname === '/api/health') return;
    isConnected()
      .then((connected) => {
        if (!connected) showNotice();
      })
      .catch(ignore);
  };

  const originalFetch = win.fetch;
  win.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      return await originalFetch.call(win, input, init);
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        onFailure(typeof input === 'object' && 'url' in input ? input.url : String(input));
      }
      throw err;
    }
  };

  const proto = win.HTMLImageElement.prototype;
  const src = Object.getOwnPropertyDescriptor(proto, 'src');
  if (!src?.set) return;
  const setSrc = src.set;
  const watched = new WeakSet<HTMLImageElement>();
  Object.defineProperty(proto, 'src', {
    ...src,
    set(this: HTMLImageElement, value: string) {
      if (!watched.has(this)) {
        watched.add(this);
        this.addEventListener('error', () => onFailure(this.src));
      }
      setSrc.call(this, value);
    },
  });
}
