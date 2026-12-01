import { expect, test, type Locator, type Page } from '@playwright/test';
import { clickMapAt, type MapTestWindow } from './map-helpers';
import { addPlaceViaMap, chooseMockPlaceByCoords } from './place-helpers';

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

/** Voyage avec le Louvre et Orsay sur J1 (services factices). */
async function tripWithTwoPlaces(page: Page) {
  const name = uniqueName('Popup');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: /J1/ }).click();
  for (const [query, result] of [
    ['Louvre', 'Musée du Louvre'],
    ['Orsay', 'Musée d’Orsay'],
  ] as const) {
    await addPlaceViaMap(page, query, result);
  }
}

const cardButton = (page: Page, name: string) =>
  page
    .getByTestId('day-timeline')
    .getByTestId('step-card')
    .filter({ hasText: name })
    .getByRole('button', { name: new RegExp(`${name} Musée`) });

/**
 * Écart (en pixels de l'écran) entre le bas de la pastille du marqueur (`.pin`, qui porte le
 * visuel agrandi) et la position projetée du lieu. Le marqueur est ancré par le bas
 * (`anchor: 'bottom'`) : l'écart doit rester nul, même mis en évidence.
 */
async function markerOffset(page: Page, name: string, lngLat: [number, number]) {
  const point = await page.evaluate(
    (position) => (window as MapTestWindow).__mapProjectForTests?.(position),
    lngLat,
  );
  const canvas = page.locator('.maplibregl-canvas');
  const box = await canvas.boundingBox();
  const width = await canvas.evaluate((el) => (el as HTMLElement).offsetWidth);
  const pin = await page
    .getByRole('button', { name: new RegExp(` · ${name}$`) })
    .locator('.pin')
    .boundingBox();
  if (!point || !box || !pin) return Number.POSITIVE_INFINITY;
  const ratio = box.width / width;
  return Math.hypot(
    pin.x + pin.width / 2 - (box.x + point.x * ratio),
    pin.y + pin.height - (box.y + point.y * ratio),
  );
}

/** Pire de deux relevés espacés : pas de faux succès pendant le zoom ou l'agrandissement. */
async function settledMarkerOffset(page: Page, name: string, lngLat: [number, number]) {
  const first = await markerOffset(page, name, lngLat);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 250)));
  return Math.max(first, await markerOffset(page, name, lngLat));
}

test('clic sur un lieu : son marqueur, mis en évidence, reste à sa position (sous la popup)', async ({
  page,
}) => {
  await tripWithTwoPlaces(page);
  await cardButton(page, 'Musée d’Orsay').click();
  await expect(page.locator('.map-marker', { hasText: '2' })).toHaveClass(/highlighted/);
  await expect
    .poll(() => settledMarkerOffset(page, 'Musée d’Orsay', [2.3266, 48.86]), { timeout: 10_000 })
    .toBeLessThan(3);
});

test('clic sur un lieu de la colonne : sélection, zoom et popup, sans ouvrir l’édition', async ({
  page,
}) => {
  await tripWithTwoPlaces(page);
  await cardButton(page, 'Musée d’Orsay').click();

  await expect(page.getByRole('dialog', { name: 'Modifier l’étape' })).toHaveCount(0);
  const popup = page.getByTestId('step-popup');
  await expect(popup).toBeVisible();
  await expect(popup).toContainText('Musée · J1');
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText('Musée d’Orsay');
  await expect(popup.getByRole('button', { name: 'Modifier' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Supprimer' })).toBeVisible();
  // Zoom sur le lieu (au moins 15, comme la référence) et carte sélectionnée.
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __mapZoomForTests: () => number }).__mapZoomForTests(),
      ),
    )
    .toBeGreaterThanOrEqual(15);
  await expect(page.getByTestId('step-card').filter({ hasText: 'Musée d’Orsay' })).toHaveClass(
    /highlighted/,
  );

  // « Modifier » ouvre l'éditeur et ferme la popup.
  await popup.getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  await expect(editor).toBeVisible();
  await expect(popup).toHaveCount(0);
  await editor.getByRole('button', { name: 'Annuler' }).click();

  // « Supprimer » demande confirmation.
  await cardButton(page, 'Musée du Louvre').click();
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText('Musée du Louvre');
  await popup.getByRole('button', { name: 'Supprimer' }).click();
  await page
    .getByRole('alertdialog', { name: 'Supprimer l’étape ?' })
    .getByRole('button', { name: 'Supprimer' })
    .click();
  await expect(page.getByTestId('step-card').filter({ hasText: 'Musée du Louvre' })).toHaveCount(0);
});

test('passer d’un lieu à l’autre garde la sélection du nouveau', async ({ page }) => {
  await tripWithTwoPlaces(page);
  await cardButton(page, 'Musée d’Orsay').click();
  await cardButton(page, 'Musée du Louvre').click();
  const popup = page.getByTestId('step-popup');
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText('Musée du Louvre');
  // Souris hors de la colonne : seule la sélection met la carte en évidence.
  await page.mouse.move(1000, 800);
  await expect(page.getByTestId('step-card').filter({ hasText: 'Musée du Louvre' })).toHaveClass(
    /highlighted/,
  );
  await expect(page.getByTestId('step-card').filter({ hasText: 'Musée d’Orsay' })).not.toHaveClass(
    /highlighted/,
  );
});

test('clic sur un marqueur de la carte : même popup', async ({ page }) => {
  await tripWithTwoPlaces(page);
  await page.locator('.map-marker', { hasText: '2' }).click();
  const popup = page.getByTestId('step-popup');
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText('Musée d’Orsay');
  await expect(popup).toContainText('Musée · J1');
});

const zoom = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __mapZoomForTests: () => number }).__mapZoomForTests(),
  );

test('clic sur un trajet : la carte cadre le tracé et ouvre sa popup (infos, Modifier, Supprimer)', async ({
  page,
}) => {
  await tripWithTwoPlaces(page);
  const tile = page.getByTestId('day-timeline').getByTestId('leg-tile');
  // Sans trajet, l'ajout n'apparaît qu'au survol de l'espace entre les lieux.
  await tile.hover();
  await tile.getByRole('button', { name: 'Trajet en Voiture' }).click();
  await expect(tile).toContainText('25 min');

  await tile.getByRole('button', { name: /Voiture/ }).click();
  await expect(page.getByRole('dialog', { name: 'Modifier le trajet' })).toHaveCount(0);
  const popup = page.getByTestId('leg-popup');
  await expect(popup).toContainText('Voiture · J1');
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText(
    'Musée du Louvre → Musée d’Orsay',
  );
  await expect(popup).toContainText('12 km · 25 min');
  // Cadrage sur le tracé (zoom 16 au plus, comme la référence).
  await expect.poll(() => zoom(page)).toBeGreaterThan(10);
  expect(await zoom(page)).toBeLessThanOrEqual(16);

  await popup.getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier le trajet' });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Fermer la fenêtre' }).click();

  await tile.getByRole('button', { name: /Voiture/ }).click();
  await popup.getByRole('button', { name: 'Supprimer' }).click();
  await expect(tile).toContainText('+ trajet');
  await expect(popup).toHaveCount(0);
});

test('clic sur une idée qui a un lieu : zoom et popup « … · Idée »', async ({ page }) => {
  await tripWithTwoPlaces(page);
  // Plus de bouton « Ajouter une idée » : le bouton « Ajouter un lieu » de la carte, sur « Tout le voyage ».
  await page.getByRole('tab', { name: 'Tout le voyage' }).click();
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await chooseMockPlaceByCoords(dialog, 'Eiffel');
  await page
    .getByRole('dialog', { name: 'Nouveau lieu' })
    .getByRole('button', { name: 'Ajouter', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('tab', { name: /J1/ }).click();

  const ideas = page.getByRole('region', { name: 'Idées' });
  await ideas
    .getByTestId('step-card')
    .getByRole('button', { name: /Tour Eiffel/ })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Modifier l’étape' })).toHaveCount(0);
  const popup = page.getByTestId('step-popup');
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText('Tour Eiffel');
  await expect(popup).toContainText('· Idée');
  await expect.poll(() => zoom(page)).toBeGreaterThanOrEqual(15);

  // L'idée sélectionnée passe au-dessus des marqueurs d'étapes : un lieu voisin ne la masque pas.
  const ideaMarker = page.locator('.map-marker.idea');
  await expect(ideaMarker).toHaveClass(/highlighted/);
  const zIndex = (marker: Locator) => marker.evaluate((el) => Number(getComputedStyle(el).zIndex));
  expect(await zIndex(ideaMarker)).toBeGreaterThan(
    await zIndex(page.locator('.map-marker', { hasText: '1' })),
  );
});

test('clic droit sur la carte : popup du lieu trouvé par Photon, ajout au jour', async ({
  page,
}) => {
  await tripWithTwoPlaces(page);
  // Entre le Louvre et Orsay, loin des marqueurs.
  await clickMapAt(page, [2.332, 48.8615], { button: 'right' });
  const popup = page.getByTestId('poi-popup');
  // Lieu renvoyé par le géocodage inverse factice (e2e/mock-services.mjs).
  await expect(popup.getByRole('heading', { level: 4 })).toHaveText('Lieu sur la carte');
  await expect(popup.locator('.cat')).toHaveText('Autre');
  await expect(popup.locator('.source')).toHaveText('OpenStreetMap');
  await expect(popup).toContainText('Paris, France');
  await expect(popup.getByRole('button', { name: 'Aux idées' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ajouter ici' })).toHaveCount(0);

  await popup.getByRole('button', { name: 'Ajouter…' }).click();
  await expect(popup).toHaveCount(0);
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await expect(form.getByLabel('Nom du lieu')).toHaveValue('Lieu sur la carte');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(
    page
      .getByTestId('day-timeline')
      .getByTestId('step-card')
      .filter({ hasText: 'Lieu sur la carte' }),
  ).toHaveCount(1);

  // Même lieu OSM ailleurs : déjà ajouté.
  await clickMapAt(page, [2.3315, 48.8592], { button: 'right' });
  await expect(popup).toContainText('Déjà ajouté');
  await expect(popup.getByRole('button', { name: 'Supprimer' })).toBeVisible();
});

test('info-bulle au-dessus des marqueurs, même mis en évidence', async ({ page }) => {
  await tripWithTwoPlaces(page);
  await page.locator('.map-marker', { hasText: '1' }).click();
  const popup = page.locator('.map-popup');
  await expect(popup).toBeVisible();
  const z = await page.evaluate(() => {
    const popupZ = Number(getComputedStyle(document.querySelector('.map-popup')!).zIndex);
    const markers = [...document.querySelectorAll('.map-marker')].map(
      (m) => Number(getComputedStyle(m).zIndex) || 0,
    );
    return { popupZ, markerZ: Math.max(...markers, 2) };
  });
  expect(z.popupZ).toBeGreaterThan(z.markerZ);
});
