import { hereName, showKeyHints } from '../native/keyHints';

export const BOOT_LOADER_ID = 'boot-loader';
export const BOOT_LOADER_FADE_MS = 300;
export const BOOT_LOADER_FALLBACK_MS = 10_000;
export const BOOT_LOADER_ERROR_MESSAGE = 'Something went wrong. Please reload.';
export const BOOT_LOADER_WEBGL_ERROR_MESSAGE =
  "This browser or device can't show 3D graphics. Try turning on hardware acceleration, or open the Orrery in another browser.";

/** The website names the browser; the iOS app and touch devices must not. */
export function getWebGlErrorMessage(): string {
  if (showKeyHints()) return BOOT_LOADER_WEBGL_ERROR_MESSAGE;
  return hereName() === 'the app'
    ? "The app can't show 3D graphics on this device. Close the app and open it again."
    : "This device can't show 3D graphics. Try another device or a desktop computer.";
}

export function getWebGlErrorTitle(): string {
  const here = hereName();
  if (here === 'the app') return "The app can't show 3D graphics";
  return here === 'this device'
    ? "This device can't show 3D graphics"
    : "This browser or device can't show 3D graphics";
}

export function isWebGlContextError(errorOrMessage: unknown): boolean {
  const msg =
    typeof errorOrMessage === 'string'
      ? errorOrMessage
      : errorOrMessage instanceof Error
        ? errorOrMessage.message
        : String(errorOrMessage ?? '');
  return /webgl|error creating webgl context|3d context|gpu context/i.test(msg);
}

export function getFriendlyBootErrorMessage(errorOrMessage: unknown): string {
  return isWebGlContextError(errorOrMessage)
    ? getWebGlErrorMessage()
    : BOOT_LOADER_ERROR_MESSAGE;
}

interface BootLoaderHandle {
  fallbackTimer: ReturnType<typeof setTimeout> | null;
  removeTimer: ReturnType<typeof setTimeout> | null;
  hidden: boolean;
  cleanupListeners: (() => void) | null;
}

const handles = new WeakMap<Document, BootLoaderHandle>();

function getHandle(doc: Document): BootLoaderHandle {
  let handle = handles.get(doc);
  if (!handle) {
    handle = {
      fallbackTimer: null,
      removeTimer: null,
      hidden: false,
      cleanupListeners: null,
    };
    handles.set(doc, handle);
  }
  return handle;
}

function getBootLoaderElement(doc?: Document | null): HTMLElement | null {
  if (!doc) return null;
  return doc.getElementById(BOOT_LOADER_ID);
}

function clearTimers(handle: BootLoaderHandle): void {
  if (handle.fallbackTimer !== null) {
    clearTimeout(handle.fallbackTimer);
    handle.fallbackTimer = null;
  }
  if (handle.removeTimer !== null) {
    clearTimeout(handle.removeTimer);
    handle.removeTimer = null;
  }
}

export function hideBootLoader(doc: Document | null | undefined = typeof document !== 'undefined' ? document : null): boolean {
  if (!doc) return false;
  const handle = getHandle(doc);
  handle.hidden = true;

  if (handle.fallbackTimer !== null) {
    clearTimeout(handle.fallbackTimer);
    handle.fallbackTimer = null;
  }

  if (handle.cleanupListeners) {
    handle.cleanupListeners();
    handle.cleanupListeners = null;
  }

  const win = doc.defaultView as (Window & { __celestialBootFallbackTimer?: ReturnType<typeof setTimeout> }) | null;
  if (win && win.__celestialBootFallbackTimer !== undefined) {
    clearTimeout(win.__celestialBootFallbackTimer);
    delete win.__celestialBootFallbackTimer;
  }

  const el = getBootLoaderElement(doc);
  if (!el) return false;

  el.classList.add('is-hidden');
  el.style.pointerEvents = 'none';
  el.setAttribute('aria-hidden', 'true');

  if (handle.removeTimer === null) {
    handle.removeTimer = setTimeout(() => {
      handle.removeTimer = null;
      const current = getBootLoaderElement(doc);
      if (current && typeof current.remove === 'function') {
        current.remove();
      } else if (current && current.parentNode) {
        current.parentNode.removeChild(current);
      }
    }, BOOT_LOADER_FADE_MS);
  }

  return true;
}

export function failBootLoader(
  doc: Document | null | undefined = typeof document !== 'undefined' ? document : null,
  message: string = BOOT_LOADER_ERROR_MESSAGE
): boolean {
  if (!doc) return false;
  const handle = getHandle(doc);
  if (handle.hidden) return false;

  const el = getBootLoaderElement(doc);
  if (!el || el.classList.contains('is-hidden')) return false;

  el.style.pointerEvents = 'none';
  el.setAttribute('data-boot-state', 'error');

  const bar = el.querySelector('.boot-bar');
  const existingError = el.querySelector('.boot-error');
  if (existingError) {
    existingError.textContent = message;
  } else {
    const msgEl = doc.createElement('p');
    msgEl.className = 'boot-error';
    msgEl.setAttribute('role', 'alert');
    msgEl.textContent = message;
    if (bar && bar.parentNode) {
      bar.parentNode.replaceChild(msgEl, bar);
    } else {
      el.appendChild(msgEl);
    }
  }

  return true;
}

export function initBootLoader(
  doc: Document | null | undefined = typeof document !== 'undefined' ? document : null,
  fallbackMs: number = BOOT_LOADER_FALLBACK_MS
): () => void {
  if (!doc) return () => {};
  const handle = getHandle(doc);
  const el = getBootLoaderElement(doc);
  if (!el || handle.hidden) {
    return () => {};
  }

  // Replace any inline bootstrap fallback timer with managed timer
  const win = doc.defaultView as
    | (Window & { __celestialBootFallbackTimer?: ReturnType<typeof setTimeout> })
    | null;
  if (win && win.__celestialBootFallbackTimer !== undefined) {
    clearTimeout(win.__celestialBootFallbackTimer);
    delete win.__celestialBootFallbackTimer;
  }

  if (handle.fallbackTimer !== null) {
    clearTimeout(handle.fallbackTimer);
  }

  handle.fallbackTimer = setTimeout(() => {
    handle.fallbackTimer = null;
    hideBootLoader(doc);
  }, fallbackMs);

  if (win && !handle.cleanupListeners) {
    const onWindowError = (event: ErrorEvent) => {
      // Ignore resource load failures on child elements or disabled HMR WebSocket chatter
      if (event.target && event.target !== win) return;
      const msg = String(event.message || '');
      if (/WebSocket/i.test(msg)) return;
      failBootLoader(doc, getFriendlyBootErrorMessage(event.error ?? msg));
    };
    win.addEventListener('error', onWindowError);
    handle.cleanupListeners = () => {
      win.removeEventListener('error', onWindowError);
    };
  }

  return () => {
    clearTimers(handle);
    if (handle.cleanupListeners) {
      handle.cleanupListeners();
      handle.cleanupListeners = null;
    }
  };
}

export function resetBootLoaderForTests(doc: Document): void {
  const handle = handles.get(doc);
  if (handle) {
    clearTimers(handle);
    if (handle.cleanupListeners) {
      handle.cleanupListeners();
    }
    handles.delete(doc);
  }
}
