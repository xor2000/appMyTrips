import { expect, test } from '@playwright/test';
import { accountButton } from './auth-helpers';

const bodyBackground = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('un seul thème, « Carnet clair » : aucun choix, ni sur Mon compte ni dans le menu', async ({
  page,
}) => {
  await page.goto('/compte');
  const html = page.locator('html');
  await expect(html).not.toHaveAttribute('data-theme');
  // Couleurs du fichier du thème Carnet (fond de page gris clair).
  await expect.poll(() => bodyBackground(page)).toBe('rgb(244, 246, 246)');
  for (const name of [/Automatique/, /Pastel ludique/, /Carnet clair/]) {
    await expect(page.getByRole('radio', { name })).toHaveCount(0);
  }

  await accountButton(page).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('group', { name: 'Thème' })).toHaveCount(0);
  await expect(menu.getByRole('menuitemradio', { name: /Pastel|Carnet|Automatique/ })).toHaveCount(
    0,
  );
});

test('un ancien thème mémorisé (Pastel sombre) est ignoré, puis effacé au chargement', async ({
  page,
}) => {
  await page.goto('/compte');
  await page.evaluate(() => localStorage.setItem('mytrips.theme', 'pastel-dark'));
  await page.reload();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  await expect.poll(() => bodyBackground(page)).toBe('rgb(244, 246, 246)');
  expect(await page.evaluate(() => localStorage.getItem('mytrips.theme'))).toBeNull();
});
