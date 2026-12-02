import { expect, test } from '@playwright/test';
import { DEV_EMAIL, accountButton } from './auth-helpers';

test('la page d’accueil affiche MyTrips', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/MyTrips/);
  await expect(page.getByRole('link', { name: /mytrips/i })).toBeVisible();
});

test('l’e-mail de l’utilisateur connecté est affiché via /api/me', async ({ page }) => {
  await page.goto('/');
  await accountButton(page, DEV_EMAIL).click();
  await expect(page.getByRole('menu')).toContainText(DEV_EMAIL);
});

test('une route inconnue du front renvoie la SPA (fallback)', async ({ page }) => {
  await page.goto('/trips/inexistant');
  await expect(page.getByRole('link', { name: /mytrips/i })).toBeVisible();
});

test('/api/health répond sur la même origine', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
