import type { Page } from '@playwright/test';
import {
  test, expect, bar, openApp, ready, goToBody, crumb, openFromMenu, sheet, shownDate,
  labelOnScreen, pinch, drag, countDraws, draws, PANELS,
} from './fixtures';

test.describe('opening', () => {
  // UTC+14, where the local date is a day ahead of UTC for this instant.
  test.use({ timezoneId: 'Pacific/Kiritimati' });

  test("opens on today's local date", async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-03-15T20:00:00Z'));
    // Freeze the animation clock so the opening date cannot move before it is read.
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf(() => cb(1000));
      performance.now = () => 1000;
    });
    await openApp(page);
    expect(await shownDate(page)).toBe('2027-03-16');
  });
});

test('time is moving when it opens', async ({ page }) => {
  await openApp(page);
  await expect(bar(page).playPause).toHaveAccessibleName('Pause simulation');
  await expect(bar(page).time).toHaveAccessibleName('Time, 1 day/s');
  const first = await shownDate(page);
  await expect.poll(() => shownDate(page), { intervals: [1500] }).not.toBe(first);
});

test('no box or alert on opening', async ({ page }) => {
  let nativeDialogs = 0;
  page.on('dialog', (d) => { nativeDialogs++; void d.dismiss(); });
  await openApp(page);
  await page.waitForTimeout(5000); // late pop-ups
  await expect(page.locator('[role=dialog], [role=alertdialog], [role=alert]').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator(PANELS).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByTestId('hud-bottom-sheet').filter({ visible: true })).toHaveCount(0);
  expect(nativeDialogs).toBe(0);
});

test('pinch zooms and the Juno and Cassini labels appear', async ({ page }) => {
  // The planets measured below must be on screen, which depends on the date.
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  await openApp(page);
  const saturn = page.getByRole('button', { name: 'Saturn', exact: true });
  const neptune = page.getByRole('button', { name: 'Neptune', exact: true });
  const spread = async () => {
    const [a, b] = [await saturn.boundingBox(), await neptune.boundingBox()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const before = await spread();
  await pinch(page, 1.4);
  await expect.poll(spread).toBeGreaterThan(before * 1.15);
  // A narrow screen may need the view turned before a probe's planet has room for its name.
  const seen = new Set<string>();
  for (let turn = 0; turn < 8 && seen.size < 2; turn++) {
    await page.waitForTimeout(1500);
    for (const probe of ['Juno', 'Cassini']) if (await labelOnScreen(page, probe)) seen.add(probe);
    if (seen.size < 2) await drag(page, -60);
  }
  expect([...seen].sort()).toEqual(['Cassini', 'Juno']);
});

test('Jupiter opens and time slows', async ({ page }) => {
  await openApp(page);
  await goToBody(page, 'Jupiter');
  await expect(sheet(page)).toContainText('Gas Giant');
  await expect(bar(page).time).toHaveAccessibleName(/^Time, 0\.\d+ days\/s$/);
});

test('Land on Mars opens and you can get back', async ({ page }) => {
  await openApp(page);
  await goToBody(page, 'Mars');
  await page.getByRole('button', { name: 'Land on Mars' }).click();
  await expect(page.getByText('Jezero Crater').first()).toBeVisible();
  await page.getByRole('button', { name: 'Back to orbit' }).click();
  await expect(page.getByRole('button', { name: 'Back to orbit' })).toHaveCount(0, { timeout: 45_000 });
  await expect(bar(page).goTo).toBeVisible();
  await expect(crumb(page, 'Mars')).toBeVisible();
});

test('Voyager 1 shows distance and signal time', async ({ page }) => {
  await openApp(page);
  // There is no "Go to Voyager 1" item on screen; the way in is Menu, then Voyager 1 & 2.
  await openFromMenu(page, /^Voyager 1 & 2$/);
  await expect(crumb(page, 'Voyager 1')).toBeVisible();
  const open = page.getByRole('button', { name: 'Open card' });
  if (await open.isVisible()) await open.click();
  await expect(sheet(page)).toContainText(/1\d\d\.\d+ AU/);
  await expect(sheet(page)).toContainText(/\d+h \d\dm \d\ds 1-way/);
});

test('Events lists items and tapping one jumps there', async ({ page }) => {
  await openApp(page);
  await bar(page).playPause.click(); // at 1 day/s the next event changes while we read it
  await bar(page).events.click();
  const panel = page.getByTestId('phone-events-panel');
  await expect(panel.getByRole('button', { name: /(Eclipse|Transit|:\d).*·/ }).first()).toBeVisible();
  // Reads "Next: Earth · Luna in 13 d", "Saturn–Enceladus in 1 h" or "Next: Mars · Deimos now".
  const next = panel.getByRole('button', { name: / in \d| now$/ }).first(); // "now" while one is happening
  const body = (await next.innerText()).replace(/^Next: /, '').match(/^[A-Za-z]+/)?.[0];
  expect(body, 'the next event names a body').toBeTruthy();
  await next.click();
  await expect(crumb(page, body!)).toBeVisible();
});

for (const system of ['TRAPPIST-1', 'Kepler-186']) {
  test(`${system} loads`, async ({ page }) => {
    await openApp(page);
    await openFromMenu(page, new RegExp(`^${system}`));
    await expect(crumb(page, system)).toBeVisible();
    await expect.poll(() =>
      page.getByRole('button', { name: new RegExp(`^${system} [b-h]`) }).count()
    ).toBeGreaterThan(2);
  });
}

test('the Titan card shows its own facts and atmosphere, no Saturn ring text', async ({ page }) => {
  await openApp(page);
  await goToBody(page, 'Saturn');
  await page.getByRole('button', { name: 'Saturn Moons' }).click();
  // The moon row can sit under the bottom bar, so it is clicked directly.
  await page.getByRole('button', { name: /^Titan\s*(Wax|Wan|New|Full|First|Last|Third)/ }).dispatchEvent('click');
  await expect(crumb(page, 'Titan')).toBeVisible();
  const card = sheet(page);
  await expect(card).toContainText('Dense-Atmosphere Hydrocarbon World · Saturn');
  await expect(card).toContainText('Atmosphere:');
  await expect(card).toContainText('Mean Radius');
  await expect(card).not.toContainText(/\brings?\b|ringed|cassini division/i);
});

for (const [row, path, heading] of [
  ['Help & Support', '/support', /Support/i],
  ['Privacy', '/privacy.html', /Privacy/i],
] as const) {
  test(`${row} opens and the 3D view keeps drawing afterwards`, async ({ page, context }) => {
    await countDraws(page);
    await openApp(page);
    await bar(page).menu.click();
    const [outside] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('menuitem', { name: new RegExp(`^${row}`) }).click(),
    ]);
    await outside.waitForLoadState();
    expect(new URL(outside.url()).pathname).toBe(path);
    await expect(outside.getByRole('heading', { level: 1 })).toContainText(heading);
    await outside.close();
    await page.bringToFront();
    await ready(page);
    const before = await draws(page);
    await expect.poll(() => draws(page)).toBeGreaterThan(before + 100);
  });
}

/** Buttons that stick out of the screen, or that something else is covering. */
async function cutOff(page: Page, where: 'bars' | 'sheet') {
  return page.evaluate(([area, panels]) => {
    const roots = area === 'sheet'
      ? [...document.querySelectorAll(panels)]
      : [
          document.querySelector('header')!,
          [...document.querySelectorAll('button')]
            .find((b) => b.getAttribute('aria-label') === 'More: View, Layers, and Look')!.parentElement!.parentElement!,
        ];
    const bad: string[] = [];
    for (const el of roots.flatMap((r) => [...r.querySelectorAll('button, input, a[href]')])) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
      const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40);
      const box = `${name} [x ${Math.round(r.left)}..${Math.round(r.right)}, y ${Math.round(r.top)}..${Math.round(r.bottom)}]`;
      if (r.left < -1 || r.right > innerWidth + 1) bad.push(`off the side: ${box}`);
      if (area === 'bars') {
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (r.top < -1 || r.bottom > innerHeight + 1) bad.push(`off top or bottom: ${box}`);
        else if (hit && !el.contains(hit) && !hit.contains(el)) bad.push(`covered: ${box}`);
      }
    }
    return bad;
  }, [where, PANELS] as const);
}

test('no cut-off buttons in the bars or the open sheets', async ({ page }) => {
  await openApp(page);
  await expect.poll(() => cutOff(page, 'bars')).toEqual([]); // the bar slides in
  for (const button of ['menu', 'time', 'goTo', 'events', 'more'] as const) {
    await bar(page)[button].click();
    await expect(page.locator(PANELS).filter({ visible: true }).first()).toBeVisible();
    await expect.poll(() => cutOff(page, 'sheet'), { message: `${button} sheet` }).toEqual([]); // slides in
    await openApp(page);
  }
});

test('speed control and Pause work', async ({ page }) => {
  await openApp(page);
  await bar(page).time.click();
  await page.getByRole('menuitemradio', { name: /^Weekly/ }).click();
  await expect(bar(page).time).toHaveAccessibleName('Time, 7 days/s');
  const close = page.getByRole('button', { name: 'Close Time menu' });
  if (await close.isVisible()) await close.click();

  await bar(page).playPause.click();
  await expect(bar(page).playPause).toHaveAccessibleName('Play simulation');
  await page.waitForTimeout(1000); // pausing coasts to a stop rather than halting at once
  const paused = await shownDate(page);
  await page.waitForTimeout(2000);
  expect(await shownDate(page)).toBe(paused);

  await bar(page).playPause.click();
  await expect.poll(() => shownDate(page), { intervals: [1000] }).not.toBe(paused);
});

// These start with empty storage (no openApp), as a first-time visitor does.
const tour = (page: Page) => page.getByRole('dialog', { name: 'Walkthrough' });
const viewer = (page: Page) => page.getByRole('dialog', { name: 'User guide' });
const guideTitle = (page: Page) =>
  page.frameLocator('iframe[title="User guide"]').getByRole('heading', { level: 1, name: 'User guide' });

async function firstVisit(page: Page) {
  await page.goto('/');
  await ready(page);
  await expect(tour(page)).toBeVisible();
}

async function lastStep(page: Page) {
  for (let i = 0; i < 4; i++) await tour(page).getByRole('button', { name: 'Next' }).click();
}

test('the walkthrough shows on a first visit, with five steps that fit the screen', async ({ page }) => {
  await firstVisit(page);
  const dots = tour(page).getByTestId('walkthrough-dot');
  await expect(dots).toHaveCount(5);
  for (let step = 1; step <= 5; step++) {
    await expect(tour(page)).toContainText(`Step ${step} of 5`);
    for (const button of await tour(page).getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      const size = page.viewportSize()!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    }
    if (step < 5) await tour(page).getByRole('button', { name: 'Next' }).click();
  }
  await tour(page).getByRole('button', { name: 'Back' }).click();
  await expect(tour(page)).toContainText('Step 4 of 5');
});

test('the walkthrough keeps focus inside and app shortcuts off', async ({ page }) => {
  await firstVisit(page);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await tour(page).evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(tour(page)).toBeVisible();
});

for (const how of ['Skip', 'Escape']) {
  test(`${how} closes the walkthrough and it stays closed after a reload`, async ({ page }) => {
    await firstVisit(page);
    if (how === 'Skip') await tour(page).getByRole('button', { name: 'Skip' }).click();
    else await page.keyboard.press('Escape');
    await expect(tour(page)).toHaveCount(0);
    await page.reload();
    await ready(page);
    await page.waitForTimeout(1500); // the walkthrough loads after the app
    await expect(tour(page)).toHaveCount(0);
  });
}

test('Menu, Replay walkthrough shows it again from step 1', async ({ page }) => {
  await openApp(page);
  await openFromMenu(page, /^Replay walkthrough$/);
  await expect(tour(page)).toContainText('Step 1 of 5');
  await tour(page).getByRole('button', { name: 'Skip' }).click();
  await expect(tour(page)).toHaveCount(0);
});

test('See the full guide opens the guide and Close returns to the app', async ({ page }) => {
  await firstVisit(page);
  await lastStep(page);
  await tour(page).getByRole('button', { name: 'See the full guide' }).click();
  await expect(tour(page)).toHaveCount(0);
  await expect(guideTitle(page)).toBeVisible();
  const close = viewer(page).getByRole('button', { name: 'Close' });
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(viewer(page)).toHaveCount(0);
  await expect(bar(page).goTo).toBeVisible();
});

test('Start exploring closes the walkthrough', async ({ page }) => {
  await firstVisit(page);
  await lastStep(page);
  await tour(page).getByRole('button', { name: 'Start exploring' }).click();
  await expect(tour(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('orrery.walkthroughSeen.v1'))).not.toBeNull();
});

test('Menu, User guide opens the guide, and Escape inside it closes it', async ({ page }) => {
  await openApp(page);
  await goToBody(page, 'Jupiter');
  await openFromMenu(page, /^User guide$/);
  await expect(guideTitle(page)).toBeVisible();
  await guideTitle(page).click();
  await page.keyboard.press('Escape');
  await expect(viewer(page)).toHaveCount(0);
  await expect(crumb(page, 'Jupiter')).toBeVisible(); // the 3D view kept its place
});

test('Tab stays in the open guide, and focus returns to Menu on close', async ({ page }) => {
  await openApp(page);
  await openFromMenu(page, /^User guide$/);
  await expect(guideTitle(page)).toBeVisible();
  // Nothing behind the guide can take focus.
  expect(
    await page.evaluate(() => {
      const menu = document.querySelector<HTMLElement>('[data-testid="phone-menu-button"]')!;
      menu.focus();
      return document.activeElement === menu;
    })
  ).toBe(false);
  await viewer(page).getByRole('button', { name: 'Close' }).click();
  await expect(bar(page).menu).toBeFocused();
});

test.describe('iPad size', () => {
  // The screen too: a touch device with a small screen gets the phone layout (foldables).
  test.use({ viewport: { width: 1024, height: 1366 }, screen: { width: 1024, height: 1366 } });

  test('the walkthrough and the menu use the names on this screen', async ({ page }) => {
    await page.goto('/');
    await expect(tour(page)).toBeVisible({ timeout: 45_000 });
    for (let i = 0; i < 2; i++) await tour(page).getByRole('button', { name: 'Next' }).click();
    await expect(tour(page)).toContainText('Show Controls');
    await tour(page).getByRole('button', { name: 'Next' }).click();
    await expect(tour(page)).toContainText('Tools');
    await tour(page).getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: /^Tools/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Replay walkthrough' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'User guide' }).click();
    await expect(guideTitle(page)).toBeVisible();
  });
});

const DESKTOP = { viewport: { width: 1440, height: 900 }, screen: { width: 1440, height: 900 }, isMobile: false, hasTouch: false };
const IPAD = { viewport: { width: 1024, height: 1366 }, screen: { width: 1024, height: 1366 } };
const UPRIGHT = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } };
const SIDEWAYS = { viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } };

/** Opens the app as a returning visitor. iPad and desktop start with the controls hidden. */
async function openAnySize(page: Page, wide: boolean) {
  await page.addInitScript(() => localStorage.setItem('orrery.walkthroughSeen.v1', '1'));
  await page.goto('/');
  await expect(page.locator('#boot-loader:not(.is-hidden)')).toHaveCount(0, { timeout: 45_000 });
  if (wide) await page.getByRole('button', { name: 'Show Controls' }).click();
  await ready(page);
}

/** The bold words in one line of the guide, in reading order. */
const guideWords = (page: Page, id: string) =>
  page.evaluate(async (lineId) => {
    const html = await (await fetch('/guide.html')).text();
    const line = new DOMParser().parseFromString(html, 'text/html').getElementById(lineId);
    return [...(line?.querySelectorAll('strong') ?? [])].map((s) => s.textContent ?? '');
  }, id);

for (const [size, screen, wide] of [
  ['desktop', DESKTOP, true],
  ['iPad', IPAD, true],
  ['upright phone', UPRIGHT, false],
] as const) {
  test.describe(`landing, ${size}`, () => {
    test.use(screen);

    test('Land on Mars is in the card, and on the side, that the guide names', async ({ page }) => {
      await openAnySize(page, wide);
      const [side, heading, button] = await guideWords(page, wide ? 'land-wide' : 'land-phone');
      expect(side).toBe(wide ? 'left' : 'bottom');
      await goToBody(page, 'Mars');
      const card = page
        .locator('[data-hud-card="telemetry"], [data-testid="hud-bottom-sheet"]')
        .filter({ has: page.getByText(heading, { exact: true }), visible: true });
      await expect(card).toHaveCount(1);
      // On a wide screen the card starts folded, and the guide says to open it.
      if (wide) await card.getByRole('button', { name: 'Expand telemetry' }).click();
      const land = card.getByRole('button', { name: button });
      await expect(land).toBeInViewport({ ratio: 1 });
      const box = (await land.boundingBox())!;
      if (side === 'left') expect(box.x + box.width).toBeLessThan(screen.viewport.width / 2);
      else expect(box.y).toBeGreaterThan(screen.viewport.height / 2);

      if (wide) {
        const [otherSide, otherHeading] = await guideWords(page, 'land-other');
        expect(otherSide).toBe('right');
        const other = page.locator('[data-hud-right-stack]').getByText(otherHeading, { exact: true });
        await expect(other).toBeInViewport();
        expect((await other.boundingBox())!.x).toBeGreaterThan(screen.viewport.width / 2);
      }
    });
  });
}

for (const [size, screen, wide] of [
  ['desktop', DESKTOP, true],
  ['iPad', IPAD, true],
  ['upright phone', UPRIGHT, false],
  ['sideways phone', SIDEWAYS, false],
] as const) {
  test.describe(`menu, ${size}`, () => {
    test.use(screen);

    test('Replay walkthrough and User guide show without scrolling', async ({ page }) => {
      await openAnySize(page, wide);
      await page.locator('[data-menu-button]').click();
      const replay = page.getByRole('menuitem', { name: 'Replay walkthrough' });
      const guide = page.getByRole('menuitem', { name: 'User guide' });
      for (const row of [replay, guide]) {
        await expect(row).toHaveCount(1);
        await expect(row).toBeInViewport({ ratio: 1 });
        if (screen !== DESKTOP) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      if (wide) {
        const sound = page.getByRole('menuitem', { name: /Soundscape/ });
        const y = async (row: typeof replay) => (await row.boundingBox())!.y;
        expect(await y(sound)).toBeLessThan(await y(replay));
        expect(await y(replay)).toBeLessThan(await y(guide));
      }
    });
  });
}
