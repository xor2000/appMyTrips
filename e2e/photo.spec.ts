import { expect, test } from '@playwright/test';
import { addPlaceViaMap } from './place-helpers';

/** Style de carte minimal : les e2e ne dépendent pas des serveurs de tuiles. */
const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#dfe9e4' } }],
};

const uniqueName = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

test.beforeEach(async ({ context }) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: EMPTY_STYLE })
      : route.abort(),
  );
  await context.route('https://*.open-meteo.com/**', (route) => route.abort());
});

test('photo d’un lieu : ajout dans la fenêtre élargie, affichage dans la popup, retrait', async ({
  page,
}) => {
  const name = uniqueName('Photo');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: /J1/ }).click();
  await addPlaceViaMap(page, 'Louvre', 'Musée du Louvre');

  const card = page.getByTestId('day-timeline').getByTestId('step-card').first();
  await card.getByRole('button', { name: /Musée du Louvre/ }).click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  // Fenêtre élargie en deux onglets : la photo dans « Le lieu », la position dans « Organisation ».
  expect((await editor.boundingBox())!.width).toBeGreaterThan(800);
  await expect(editor.getByRole('tab')).toHaveText(['Le lieu', 'Organisation']);
  // Image PNG de 2 × 2 px fabriquée par le navigateur (valide pour createImageBitmap).
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    canvas.getContext('2d')!.fillRect(0, 0, 2, 2);
    return canvas.toDataURL('image/png');
  });
  const PNG = Buffer.from(dataUrl.split(',')[1]!, 'base64');
  await editor.getByLabel('Ajouter une photo').setInputFiles({
    name: 'louvre.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  const img = editor.getByRole('img', { name: 'Musée du Louvre' });
  await expect(img).toBeVisible();
  // Image servie par l'API (R2 local), effectivement décodée.
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2);
  await editor.getByRole('button', { name: 'Annuler' }).click();

  await card.getByRole('button', { name: /Musée du Louvre/ }).click();
  await expect(
    page.getByTestId('step-popup').getByRole('img', { name: 'Musée du Louvre' }),
  ).toBeVisible();

  await page.getByTestId('step-popup').getByRole('button', { name: 'Modifier' }).click();
  await editor.getByRole('button', { name: 'Retirer la photo' }).click();
  await expect(editor.getByLabel('Ajouter une photo')).toBeAttached();
  await expect(editor.getByRole('img')).toHaveCount(0);
});
