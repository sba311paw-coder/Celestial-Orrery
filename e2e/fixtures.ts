import { test as base, expect, type Page } from '@playwright/test';

// Third-party noise that does not fail a test. Keep this list short and report it.
export const EXCLUDED_REQUESTS: { host: string; error: RegExp; why: string }[] = [
  {
    host: 'space.physics.uiowa.edu',
    error: /cancelled/i,
    why: 'University of Iowa space audio: WebKit cancels the download itself',
  },
  {
    host: 'www-pw.physics.uiowa.edu', // redirects to the host above
    error: /cancelled/i,
    why: 'University of Iowa space audio: WebKit cancels the download itself',
  },
  {
    host: 'assets.science.nasa.gov',
    error: /cancelled/i,
    why: 'NASA space audio: WebKit cancels the download itself',
  },
];

/** Every test fails on a console error, an uncaught exception or a failed request. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ context }, use) => {
      const problems: string[] = [];
      context.on('console', (m) => {
        if (m.type() === 'error') problems.push(`console error: ${m.text()} (${m.location().url})`);
      });
      context.on('weberror', (e) => problems.push(`uncaught: ${e.error().message}`));
      context.on('requestfailed', (r) => {
        const error = r.failure()?.errorText ?? '';
        const { hostname } = new URL(r.url());
        if (EXCLUDED_REQUESTS.some((x) => x.host === hostname && x.error.test(error))) return;
        problems.push(`request failed: ${r.url()} ${error}`);
      });
      context.on('response', (r) => {
        if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
      });
      await use(problems);
      expect(problems, 'console errors, exceptions and failed requests').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const bar = (page: Page) => ({
  playPause: page.getByRole('button', { name: /^(Pause|Play) simulation$/ }).last(),
  time: page.getByRole('button', { name: /^Time, / }),
  goTo: page.getByRole('button', { name: 'Go to', exact: true }),
  events: page.getByRole('button', { name: /^Events, / }),
  more: page.getByRole('button', { name: 'More: View, Layers, and Look' }),
  menu: page.getByRole('button', { name: 'Menu', exact: true }),
});

export async function openApp(page: Page) {
  // A returning visitor, so the first-visit walkthrough does not cover the app.
  await page.addInitScript(() => localStorage.setItem('orrery.walkthroughSeen.v1', '1'));
  await page.goto('/');
  await ready(page);
}

export async function ready(page: Page) {
  await expect(bar(page).goTo).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#boot-loader:not(.is-hidden)')).toHaveCount(0, { timeout: 45_000 });
}

export async function goToBody(page: Page, name: string) {
  await bar(page).goTo.click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
  await expect(crumb(page, name)).toBeVisible();
}

/** The name in the top bar. */
export const crumb = (page: Page, name: string) =>
  page.locator('header').getByText(name, { exact: true });

export async function openFromMenu(page: Page, item: RegExp) {
  await bar(page).menu.click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** The open planet, moon or Voyager card. */
export const sheet = (page: Page) => page.getByTestId('hud-bottom-sheet').last();

/** The Menu, Time, Go to, More and Events sheets. */
export const PANELS = '[data-testid="phone-merged-menu"], [data-sheet-mode], [data-testid="phone-events-panel"]';

/** The date the app is showing, read from the Menu. */
export async function shownDate(page: Page): Promise<string> {
  await bar(page).menu.click();
  const value = await page.getByLabel('Jump to simulation epoch date').inputValue();
  await page.getByRole('button', { name: 'Close Menu' }).click();
  return value;
}

/** A 3D name label that is really on screen (hidden ones sit at the top-left corner). */
export async function labelOnScreen(page: Page, name: string) {
  return page.evaluate((wanted) => {
    return [...document.querySelectorAll('button')].some((b) => {
      if (b.textContent?.trim() !== wanted) return false;
      const r = b.getBoundingClientRect();
      const s = getComputedStyle(b);
      return r.width > 0 && r.x > 0 && r.y > 0 && r.right <= innerWidth && r.bottom <= innerHeight
        && s.visibility !== 'hidden' && Number(s.opacity) > 0.1;
    });
  }, name);
}

/** One finger dragging sideways, which turns the 3D view. */
export async function drag(page: Page, dx: number) {
  await page.evaluate(async (distance) => {
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    const canvas = [...document.querySelectorAll('canvas')].sort(
      (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight
    )[0];
    const x = innerWidth / 2;
    const fire = (type: string, at: number) =>
      canvas.dispatchEvent(new PointerEvent(type, {
        pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true,
        clientX: at, clientY: innerHeight * 0.75, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      }));
    fire('pointerdown', x);
    for (let i = 1; i <= 15; i++) {
      fire('pointermove', x + (distance * i) / 15);
      await new Promise((r) => requestAnimationFrame(r));
    }
    fire('pointerup', x + distance);
  }, dx);
}

/** Two fingers moving apart (scale > 1 zooms in) on the 3D view. */
export async function pinch(page: Page, scale: number) {
  await page.evaluate(async (factor) => {
    // Made-up touches have no real pointer to capture.
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    const canvas = [...document.querySelectorAll('canvas')].sort(
      (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight
    )[0];
    const cx = innerWidth / 2;
    const cy = innerHeight / 2;
    const start = factor > 1 ? 30 : 30 / factor;
    const fire = (type: string, id: number, x: number) =>
      canvas.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true,
        clientX: x, clientY: cy, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      }));
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    fire('pointerdown', 1, cx - start);
    fire('pointerdown', 2, cx + start);
    for (let i = 1; i <= 12; i++) {
      const half = start * (1 + (factor - 1) * (i / 12));
      fire('pointermove', 1, cx - half);
      fire('pointermove', 2, cx + half);
      await frame();
    }
    fire('pointerup', 1, cx - start * factor);
    fire('pointerup', 2, cx + start * factor);
  }, scale);
}

/** Counts WebGL draw calls, to prove the 3D view is still drawing. */
export async function countDraws(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __draws: number };
    w.__draws = 0;
    for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      for (const fn of ['drawArrays', 'drawElements'] as const) {
        const real = proto[fn] as (...a: number[]) => void;
        (proto as unknown as Record<string, unknown>)[fn] = function (this: unknown, ...a: number[]) {
          w.__draws++;
          return real.apply(this, a);
        };
      }
    }
  });
}

export const draws = (page: Page) =>
  page.evaluate(() => (window as unknown as { __draws: number }).__draws);
