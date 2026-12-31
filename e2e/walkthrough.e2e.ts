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
  // Reads "Next: Earth · Luna in 13 d" or "Saturn–Enceladus in 1 h".
  const next = panel.getByRole('button', { name: / (in \d|now\b)/ }).first(); // "now" under ~30 min away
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
