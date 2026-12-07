import { type Page, expect, test } from '@playwright/test';

type Stats = { samples: number; medianMs: number; p95Ms: number; maxMs: number };
type W = Window & { __mascotEvents: { type: string; [k: string]: unknown }[]; __mascot?: { controller: { stats(): Stats } | null } | null };

const mascot = (page: Page) => page.locator('.animatic-mascot');
const state = (page: Page) => mascot(page).getAttribute('data-state');
const waitState = (page: Page, s: string, timeout = 15_000) => expect(mascot(page)).toHaveAttribute('data-state', s, { timeout });

test.describe('Albert interactive mascot', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop suite');

  test('full sequence: hidden → break → emerge → greet → point → click → react → idle', async ({ page }) => {
    await page.goto('/?reducedMotion=0');
    await expect(mascot(page)).toHaveAttribute('data-ready', 'true');
    // Scene 1: page looks normal, character hidden.
    expect(await state(page)).toBe('Hidden');
    await expect(page.locator('.animatic-character-wrap')).toBeHidden();
    // Scene 2: screen fracture overlay is drawn; the page underneath is untouched.
    await waitState(page, 'BreakingScreen');
    await expect(page.locator('.animatic-screen-break')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText('Building playful, interactive interfaces.');
    // Scene 3: emergence.
    await waitState(page, 'Emerging');
    await expect(page.locator('.animatic-character-wrap')).toBeVisible();
    // Scene 4: greeting with typewriter dialogue.
    await waitState(page, 'Greeting');
    await expect(page.locator('.animatic-bubble')).toHaveAttribute('data-line', 'greet');
    await expect(page.locator('.animatic-bubble__text')).toHaveText('Hey! My name is Albert.', { timeout: 5000 });
    // Scene 5: call to action with highlighted link, pointing pose.
    await waitState(page, 'Pointing');
    const link = page.locator('[data-link="portfolio"]');
    await expect(link).toHaveText('Click here!', { timeout: 5000 });
    await expect(page.locator('[data-slot="hand_r"] [data-attachment="point"]')).toBeVisible({ timeout: 3000 });
    // Scene 6: interactive idle while waiting.
    await waitState(page, 'WaitingForInteraction');
    // Scene 7: click reaction → app event → portfolio revealed.
    await expect(page.getByTestId('projects')).toHaveAttribute('data-revealed', 'false');
    await link.click();
    await waitState(page, 'Reacting', 2000);
    await expect(page.getByTestId('projects')).toHaveAttribute('data-revealed', 'true');
    const events = await page.evaluate(() => (window as unknown as W).__mascotEvents);
    expect(events).toContainEqual({ type: 'app', name: 'portfolio:reveal' });
    expect(events).toContainEqual({ type: 'link', id: 'portfolio' });
    await waitState(page, 'Idle');
    await expect(page.locator('.animatic-bubble')).toHaveAttribute('data-visible', 'false');
    // State order was exactly the scripted one (no duplicate/skipped transitions).
    const all = await page.evaluate(() => (window as unknown as W).__mascotEvents);
    const states = all.filter((e) => e.type === 'state').map((e) => (e as { state: string }).state);
    expect(states).toEqual(['Hidden', 'BreakingScreen', 'Emerging', 'Greeting', 'Pointing', 'WaitingForInteraction', 'Reacting', 'Idle']);
  });

  test('clicks during non-interruptible states are ignored; replay works', async ({ page }) => {
    await page.goto('/?reducedMotion=0');
    await waitState(page, 'Emerging');
    await page.locator('.animatic-character-wrap g[role=button]').click({ force: true });
    expect(await state(page)).toBe('Emerging');
    await waitState(page, 'Pointing');
    await page.locator('[data-link="portfolio"]').click();
    await waitState(page, 'Idle');
    await page.getByTestId('replay').click();
    await waitState(page, 'Hidden', 2000);
    await waitState(page, 'Greeting');
  });

  test('clicking the character in Idle replays the greeting; dismiss hides it', async ({ page }) => {
    await page.goto('/?reducedMotion=1');
    await waitState(page, 'Pointing');
    await page.locator('[data-link="portfolio"]').click();
    await waitState(page, 'Idle');
    await page.locator('.animatic-character-wrap g[role=button]').click({ force: true });
    await waitState(page, 'Greeting', 2000);
    await page.locator('.animatic-bubble__close').click();
    await waitState(page, 'Hiding', 2000);
    await waitState(page, 'Dismissed');
    await expect(page.locator('.animatic-character-wrap')).toBeHidden();
  });

  test('reduced motion: no flying debris, instant text, still interactive', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(mascot(page)).toHaveAttribute('data-reduced-motion', 'true');
    await expect(mascot(page)).toHaveAttribute('data-tracking', 'false');
    await waitState(page, 'Greeting');
    // Typewriter is skipped: full text immediately.
    await expect(page.locator('.animatic-bubble__text')).toHaveText('Hey! My name is Albert.', { timeout: 300 });
    // Break effect jumped to its final state: hole shown, no shard/debris particles spawned.
    expect(await page.locator('.animatic-screen-break path[fill="#eef3ff"]').count()).toBe(0);
    await waitState(page, 'Pointing');
    await page.locator('[data-link="portfolio"]').click();
    await waitState(page, 'Reacting', 2000);
  });

  test('cursor tracking moves the pupils toward the pointer', async ({ page }) => {
    await page.goto('/?reducedMotion=0');
    await waitState(page, 'WaitingForInteraction', 20_000);
    const pupilX = () => page.locator('[data-slot="pupil_l"]').evaluate((g) => Number(g.getAttribute('transform')!.match(/matrix\(([^)]+)\)/)![1]!.split(' ')[4]));
    await page.mouse.move(1270, 790);
    await page.waitForTimeout(900);
    const right = await pupilX();
    await page.mouse.move(5, 300);
    await page.waitForTimeout(900);
    const left = await pupilX();
    expect(right - left).toBeGreaterThan(4);
  });

  test('performance: measured per-frame cost and frame rate', async ({ page }, info) => {
    await page.goto('/?reducedMotion=0');
    await waitState(page, 'WaitingForInteraction', 20_000);
    const fps = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let n = 0;
          const t0 = performance.now();
          const f = () => {
            n++;
            if (performance.now() - t0 < 2000) requestAnimationFrame(f);
            else resolve((n * 1000) / (performance.now() - t0));
          };
          requestAnimationFrame(f);
        }),
    );
    const stats = await page.evaluate(() => (window as unknown as W).__mascot!.controller!.stats());
    const dom = await page.evaluate(() => document.querySelectorAll('.animatic-mascot *').length);
    info.annotations.push({ type: 'perf', description: JSON.stringify({ fps: +fps.toFixed(1), ...stats, domNodes: dom }) });
    console.log('PERF', JSON.stringify({ fps: +fps.toFixed(1), ...stats, domNodes: dom }));
    expect(stats.samples).toBeGreaterThan(30);
    // Budget: the runtime's own work must stay far below a 16.7 ms frame.
    expect(stats.p95Ms).toBeLessThan(4);
  });

  test('pauses while offscreen', async ({ page }) => {
    await page.goto('/?reducedMotion=0');
    await waitState(page, 'Greeting');
    await page.evaluate(() => {
      const dock = document.querySelector('.mascot-dock') as HTMLElement;
      dock.style.position = 'absolute';
      dock.style.top = '5000px';
    });
    await expect(mascot(page)).toHaveAttribute('data-offscreen', 'true');
    const before = await page.evaluate(() => (window as unknown as W).__mascot!.controller!.stats().samples);
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => (window as unknown as W).__mascot!.controller!.stats().samples);
    expect(after).toBe(before);
  });

  test('visual regression: deterministic frame of the pointing pose', async ({ page }) => {
    await page.addInitScript(() => {
      let s = 42;
      Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    });
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.goto('/?reducedMotion=0');
    await expect(mascot(page)).toHaveAttribute('data-ready', 'true');
    await page.clock.runFor(9000);
    await expect(mascot(page)).toHaveAttribute('data-state', 'WaitingForInteraction');
    await expect(page.locator('.mascot-dock')).toHaveScreenshot('pointing.png');
  });
});

