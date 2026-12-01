import { expect, test, type Page } from '@playwright/test';
import { addPlaceViaMap, showTab } from './place-helpers';

/** Style de carte minimal : les e2e ne dépendent pas des serveurs de tuiles. */
const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#dfe9e4' } }],
};

test.beforeEach(async ({ context }) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: EMPTY_STYLE })
      : route.abort(),
  );
  await context.route('https://*.tile.opentopomap.org/**', (route) => route.abort());
});

const uniqueName = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
const timeline = (page: Page) => page.getByTestId('day-timeline');
const card = (page: Page, name: string) =>
  timeline(page).getByTestId('step-card').filter({ hasText: name });

test('lieu fermé ce jour : pastille, compteur, déplacement vers un jour ouvert', async ({
  page,
}) => {
  // Du vendredi 10 au dimanche 12 juillet 2026.
  const name = uniqueName('Ouverture');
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
  await expect(card(page, 'Musée du Louvre')).toContainText('08:00 → 10:00');

  // Horaires saisis dans la fenêtre : alerte en direct, puis enregistrement.
  await timeline(page)
    .getByRole('button', { name: /Musée du Louvre Musée/ })
    .click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  await showTab(editor, 'Organisation');
  await editor.getByLabel('Horaires d’ouverture').fill('Sa-Su 10:00-18:00');
  await expect(editor.getByTestId('opening-check')).toHaveText('Fermé ce jour-là.');
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor).toHaveCount(0);

  await expect(card(page, 'Musée du Louvre').getByTestId('opening-alert')).toHaveText(
    'Fermé ce jour',
  );
  await expect(page.getByRole('status').filter({ hasText: '1 lieu fermé' })).toBeVisible();

  await page.getByRole('button', { name: 'Déplacer au jour 2' }).click();
  await expect(card(page, 'Musée du Louvre')).toHaveCount(0);

  // Samedi : ouvert, mais arrivée à 8 h avant l'ouverture.
  await page.getByRole('tab', { name: /J2/ }).click();
  await expect(card(page, 'Musée du Louvre').getByTestId('opening-alert')).toHaveText(
    'Ouvre à 10 h',
  );
  await expect(
    page.getByRole('status').filter({ hasText: '1 horaire d’ouverture dépassé' }),
  ).toBeVisible();
});
