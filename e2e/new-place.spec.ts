import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { clickMapAt, type MapTestWindow } from './map-helpers';
import { addPlaceViaMap, chooseMockPlaceByCoords, showTab } from './place-helpers';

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
const ideas = (page: Page) => page.getByRole('region', { name: 'Idées' });

/** Voyage de trois jours, J1 affiché. */
async function tripOnDay1(page: Page) {
  const name = uniqueName('Lieu');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: /J1/ }).click();
}

test('plus de boutons d’ajout sous les lieux du jour, dans les deux affichages', async ({
  page,
}) => {
  await tripOnDay1(page);
  for (const layout of ['Liste et carte', 'Plein écran']) {
    await page.getByRole('button', { name: layout, exact: true }).click();
    for (const name of [
      'Ajouter un lieu',
      'Ajouter un séjour',
      'Importer une randonnée (GPX)',
      'Ajouter une idée',
    ]) {
      // « Ajouter un lieu » n'existe plus que dans la barre d'outils de la carte.
      const inMap = await page
        .getByTestId('trip-map')
        .getByRole('button', { name, exact: true })
        .count();
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(inMap);
    }
    await expect(page.getByText('Importer une randonnée (GPX)')).toHaveCount(0);
  }
});

test('bouton « Ajouter un lieu » : plus de recherche ; coordonnées, compléter dans « Nouveau lieu », ajouter au jour', async ({
  page,
}) => {
  await tripOnDay1(page);
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  // La recherche par nom passe par l'outil « Rechercher un lieu » de la carte.
  await expect(dialog.getByRole('searchbox')).toHaveCount(0);
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await chooseMockPlaceByCoords(dialog, 'Louvre');

  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await expect(form.getByLabel('Nom du lieu')).toHaveValue('Musée du Louvre');
  await expect(form.getByRole('radio', { name: 'Musée' })).toBeChecked();
  await form.getByLabel('Notes').fill('Billets coupe-file');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(timeline(page).getByTestId('step-card')).toContainText(['Musée du Louvre']);
});

test('coordonnées GPS saisies : lieu situé, rangé dans les idées', async ({ page }) => {
  await tripOnDay1(page);
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await dialog.getByLabel('Latitude').fill('48.85, 2.3');
  await dialog.getByRole('button', { name: 'Utiliser ce point' }).click();

  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  // Nom du lieu le plus proche (géocodage inverse factice), point saisi.
  await expect(form.getByLabel('Nom du lieu')).toHaveValue('Lieu sur la carte');
  await expect(form.getByLabel('Latitude')).toHaveValue('48.850000');
  await expect(form.getByLabel('Longitude')).toHaveValue('2.300000');
  await showTab(form, 'Organisation');
  await form.getByLabel(/^Jour/).selectOption({ label: 'Idées (pas encore placé)' });
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ideas(page).getByTestId('step-card')).toContainText(['Lieu sur la carte']);
});

test('« Choisir sur la carte » : choix lancé aussitôt, clic sur la carte, puis « Nouveau lieu »', async ({
  page,
}) => {
  await tripOnDay1(page);
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await dialog.getByRole('button', { name: 'Choisir sur la carte' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Cliquez sur la carte' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => typeof (window as MapTestWindow).__mapProjectForTests))
    .toBe('function');
  // Carte immobile (cadrage initial terminé) avant de cliquer : sinon le clic peut se perdre.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const project = (window as MapTestWindow).__mapProjectForTests!;
        const before = project([2.3377, 48.8607]);
        await new Promise((resolve) => setTimeout(resolve, 200));
        const after = project([2.3377, 48.8607]);
        return before.x === after.x && before.y === after.y;
      }),
    )
    .toBe(true);
  await clickMapAt(page, [2.3377, 48.8607]);

  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await expect(form.getByLabel('Nom du lieu')).toHaveValue('Lieu sur la carte');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(timeline(page).getByTestId('step-card')).toContainText(['Lieu sur la carte']);
});

test('catégorie « Séjour » : un séjour de 2 nuits, en fin de J1, dans J2 et au début de J3', async ({
  page,
}) => {
  await tripOnDay1(page);
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await chooseMockPlaceByCoords(dialog, 'Hôtel des Arts');
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await form.getByText('Séjour', { exact: true }).click();
  await showTab(form, 'Organisation');
  await expect(form.getByLabel('Arrivée le')).toHaveValue('2026-07-10');
  await form.getByLabel('Départ le').fill('2026-07-12');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();

  const stays = timeline(page).getByTestId('stay-card');
  await expect(stays).toHaveText([/Hôtel des Arts.*Check-in · 17:00/]);
  await page.getByRole('tab', { name: /J2/ }).click();
  await expect(stays).toHaveText([/Départ · 10:00/, /Retour · 17:00/]);
  await page.getByRole('tab', { name: /J3/ }).click();
  await expect(stays).toHaveText([/Check-out · 10:00/]);
});

test('marqueur « H » d’un hébergement : popup avec nom et dates, « Modifier » ouvre le séjour', async ({
  page,
}) => {
  await tripOnDay1(page);
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  await chooseMockPlaceByCoords(
    page.getByRole('dialog', { name: 'Ajouter un lieu' }),
    'Hôtel des Arts',
  );
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await form.getByText('Séjour', { exact: true }).click();
  await showTab(form, 'Organisation');
  await form.getByLabel('Départ le').fill('2026-07-12');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(timeline(page).getByTestId('stay-card')).toHaveCount(1);

  // Aussi sur « Tout le voyage », où la liste ne montre pas les séjours.
  await page.getByRole('tab', { name: 'Tout le voyage' }).click();
  await page.locator('.map-marker', { hasText: 'H' }).click();
  const popup = page.getByTestId('stay-popup');
  await expect(popup).toContainText('Hébergement');
  await expect(popup).toContainText('Hôtel des Arts');
  await expect(popup).toContainText('Arrivée 10 juillet 2026 · 17:00');
  await expect(popup).toContainText('Départ 12 juillet 2026 · 10:00');
  await expect(popup.locator('.actions button')).toHaveText([
    'Modifier',
    'Supprimer',
    'Informations',
  ]);
  await popup.getByRole('button', { name: 'Modifier' }).click();
  const stayDialog = page.getByRole('dialog', { name: 'Modifier le séjour' });
  await expect(stayDialog).toBeVisible();
  await stayDialog.getByRole('button', { name: 'Fermer la fenêtre' }).click();

  // Fiche « Informations » de l'hébergement : peu de contenu, donc sans onglets ; dates du
  // séjour affichées directement.
  await page.locator('.map-marker', { hasText: 'H' }).click();
  await popup.getByRole('button', { name: 'Informations' }).click();
  const info = page.getByRole('dialog', { name: 'Hôtel des Arts' });
  await expect(info).toContainText('Départ 12 juillet 2026 · 10:00');
  await expect(info.getByRole('tab')).toHaveCount(0);
  await expect(info.getByRole('button', { name: 'Centrer sur la carte' })).toBeVisible();
  await info.getByRole('button', { name: 'Fermer', exact: true }).click();

  // Suppression depuis l'info-bulle, après confirmation.
  await page.locator('.map-marker', { hasText: 'H' }).click();
  await popup.getByRole('button', { name: 'Supprimer' }).click();
  await page
    .getByRole('alertdialog', { name: 'Supprimer l’hébergement ?' })
    .getByRole('button', { name: 'Supprimer' })
    .click();
  await expect(page.locator('.map-marker', { hasText: 'H' })).toHaveCount(0);
});

test('catégorie « Randonnée » : GPX importé dès la création', async ({ page }) => {
  await tripOnDay1(page);
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await chooseMockPlaceByCoords(dialog, 'Louvre');
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await form.getByText('Randonnée', { exact: true }).click();
  await form.getByLabel('Importer un GPX').setInputFiles({
    name: 'crete.gpx',
    mimeType: 'application/gpx+xml',
    buffer: readFileSync(new URL('../packages/core/test/fixtures/linear.gpx', import.meta.url)),
  });
  await expect(form).toContainText('km');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(timeline(page).getByTestId('step-card')).toContainText(['GPX']);
  await expect(page.locator('.map-marker', { hasText: '⚑' })).toHaveCount(1);
});

test('« Ajouter un lieu » sur « Tout le voyage » : le nouveau lieu va dans les idées', async ({
  page,
}) => {
  await tripOnDay1(page);
  await page.getByRole('tab', { name: 'Tout le voyage' }).click();
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await chooseMockPlaceByCoords(dialog, 'Orsay');
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await expect(form.getByLabel(/^Jour/)).toHaveValue('');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ideas(page).getByTestId('step-card')).toContainText(['Musée d’Orsay']);

  // Le helper commun place par défaut dans le jour affiché.
  await page.getByRole('tab', { name: /J2/ }).click();
  await addPlaceViaMap(page, 'Louvre', 'Musée du Louvre');
  await expect(timeline(page).getByTestId('step-card')).toContainText(['Musée du Louvre']);
});
