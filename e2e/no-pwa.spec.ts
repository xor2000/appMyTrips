import { expect, test, type Page } from '@playwright/test';

/** Service workers inscrits sur la page. */
const registrations = (page: Page) =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);

test('plus de PWA : ni manifeste ni service worker inscrit', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(await registrations(page)).toBe(0);
});

test('ancien service worker encore installé : `sw.js` le remplace, vide les caches et se désinscrit', async ({
  page,
}) => {
  await page.goto('/');
  // Situation d'un navigateur qui avait installé la PWA : un service worker inscrit et un cache.
  await page.evaluate(() =>
    caches.open('ancien-cache').then((c) => c.put('/vieux', new Response('vieux'))),
  );
  // `sw.js` recharge l'onglet une fois débarrassé de lui-même : on attend ce rechargement.
  const reloaded = page.waitForEvent('load', { timeout: 15_000 });
  // Inscription lancée sans l'attendre : la page est rechargée avant qu'elle ne se termine.
  await page.evaluate(() => {
    void navigator.serviceWorker.register('/sw.js');
  });
  await reloaded;
  await expect.poll(() => registrations(page), { timeout: 15_000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 15_000 }).toEqual([]);
});
