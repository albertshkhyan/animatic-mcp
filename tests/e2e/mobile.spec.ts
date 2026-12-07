import { expect, test } from '@playwright/test';

test('mobile: touch tap on the link triggers the reaction; cursor tracking disabled', async ({ page }) => {
  await page.goto('/?reducedMotion=0');
  const m = page.locator('.animatic-mascot');
  await expect(m).toHaveAttribute('data-tracking', 'false');
  await expect(m).toHaveAttribute('data-state', 'Pointing', { timeout: 20_000 });
  const link = page.locator('[data-link="portfolio"]');
  await expect(link).toHaveText('Click here!', { timeout: 5000 });
  await expect(link).toBeInViewport();
  await link.tap();
  await expect(m).toHaveAttribute('data-state', 'Reacting', { timeout: 2000 });
  await expect(page.getByTestId('projects')).toHaveAttribute('data-revealed', 'true');
  await page.screenshot({ path: 'docs/media/mobile-reacting.png' });
});
