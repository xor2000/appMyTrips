import { expect, test, type Page } from '@playwright/test';
import { clickMapAt, dragMap, touchDragMap, waitMapStill, type MapTestWindow } from './map-helpers';
import { addPlaceViaMap, mockPlace } from './place-helpers';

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

const LOUVRE = mockPlace('Louvre');
/** Point décalé du Louvre (degrés) : la zone se dessine à côté de son marqueur. */
const at = (dLng: number, dLat: number): [number, number] => [LOUVRE.lng + dLng, LOUVRE.lat + dLat];
/** Rectangle au sud-est du Louvre, et son centre. */
const CORNERS = [at(0.01, -0.004), at(0.03, -0.004), at(0.03, -0.016), at(0.01, -0.016)];
const INSIDE = at(0.02, -0.01);

const zones = (page: Page) =>
  page.evaluate(() => (window as MapTestWindow).__mapZonesForTests?.() ?? []);
const draft = (page: Page) =>
  page.evaluate(() => (window as MapTestWindow).__mapZoneDraftForTests?.() ?? null);
const zonePopup = (page: Page) => page.getByTestId('zone-popup');

/** Voyage de trois jours avec le Louvre sur J1 : carte cadrée sur Paris, immobile. */
async function tripWithLouvre(page: Page) {
  const name = uniqueName('Zone');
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
  await expect
    .poll(() => page.evaluate(() => (window as MapTestWindow).__mapZoomForTests?.()))
    .toBeGreaterThanOrEqual(13);
  await waitMapStill(page, [LOUVRE.lng, LOUVRE.lat]);
}

/** Trace le rectangle avec le bouton « Zone » ; fermeture par clic sur le premier sommet. */
async function drawRectangle(page: Page) {
  await page.getByRole('button', { name: 'Zone', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'premier point' })).toBeVisible();
  for (const corner of CORNERS) await clickMapAt(page, corner);
  await expect.poll(() => draft(page)).toEqual({ vertices: 4 });
  await clickMapAt(page, CORNERS[0]!);
}

test('bouton « Zone » à côté de « Ajouter un lieu » ; Échap abandonne le tracé', async ({
  page,
}) => {
  await tripWithLouvre(page);
  const tools = page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).locator('..');
  await expect(tools.getByRole('button', { name: 'Zone', exact: true })).toBeVisible();
  // Ordre de la barre : Explorer la zone, Rechercher un lieu, Ajouter un lieu, Zone, hors ligne.
  expect(
    await tools
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim()),
      ),
  ).toEqual([
    'Explorer la zone',
    'Rechercher un lieu',
    'Ajouter un lieu',
    'Zone',
    'Préparer hors ligne',
  ]);

  await page.getByRole('button', { name: 'Zone', exact: true }).click();
  // Pendant le tracé, les outils sont masqués et un bandeau guide.
  await expect(page.getByRole('button', { name: 'Ajouter un lieu', exact: true })).toHaveCount(0);
  await clickMapAt(page, CORNERS[0]!);
  await clickMapAt(page, CORNERS[1]!);
  await expect.poll(() => draft(page)).toEqual({ vertices: 2 });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status').filter({ hasText: 'premier point' })).toHaveCount(0);
  await expect.poll(() => draft(page)).toBeNull();
  await expect(page.getByRole('button', { name: 'Zone', exact: true })).toBeVisible();
  expect(await zones(page)).toEqual([]);
});

test('tracer une zone, lui donner titre, description, couleur et opacité ; popup ; rechargement', async ({
  page,
}) => {
  await tripWithLouvre(page);
  await drawRectangle(page);

  const dialog = page.getByRole('dialog', { name: 'Nouvelle zone' });
  await dialog.getByLabel('Titre').fill('Éviter');
  await dialog.getByLabel('Description').fill('Travaux sur la place');
  await dialog.getByTitle('Rose').click();
  await dialog.getByLabel(/Opacité du remplissage/).fill('60');
  await dialog.getByRole('button', { name: 'Créer la zone' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => draft(page)).toBeNull();
  await expect.poll(async () => (await zones(page)).map((z) => z.opacity)).toEqual([0.6]);

  await clickMapAt(page, INSIDE);
  await expect(zonePopup(page).getByRole('heading', { level: 4 })).toHaveText('Éviter');
  await expect(zonePopup(page)).toContainText('Travaux sur la place');
  await expect(zonePopup(page)).toContainText('km²');

  await page.reload();
  await expect.poll(async () => (await zones(page)).length).toBe(1);
});

test('modifier titre et couleur, puis la forme (point milieu glissé), puis supprimer', async ({
  page,
}) => {
  await tripWithLouvre(page);
  // Fermeture par double-clic sur le dernier sommet, cette fois.
  await page.getByRole('button', { name: 'Zone', exact: true }).click();
  for (const corner of CORNERS.slice(0, 3)) await clickMapAt(page, corner);
  await clickMapAt(page, CORNERS[3]!, { clickCount: 2 });
  const create = page.getByRole('dialog', { name: 'Nouvelle zone' });
  await create.getByLabel('Titre').fill('Quartier');
  await create.getByRole('button', { name: 'Créer la zone' }).click();
  await expect.poll(async () => (await zones(page)).length).toBe(1);
  const before = (await zones(page))[0]!;

  await clickMapAt(page, INSIDE);
  await zonePopup(page).getByRole('button', { name: 'Modifier', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Modifier la zone' });
  await expect(edit.getByLabel('Titre')).toHaveValue('Quartier');
  await edit.getByLabel('Titre').fill('À éviter');
  await edit.getByTitle('Vert').click();
  await edit.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(edit).toHaveCount(0);
  await expect.poll(async () => (await zones(page))[0]?.color).not.toBe(before.color);

  await clickMapAt(page, INSIDE);
  await expect(zonePopup(page).getByRole('heading', { level: 4 })).toHaveText('À éviter');
  await zonePopup(page).getByRole('button', { name: 'Modifier la forme' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'À éviter' })).toBeVisible();
  await expect.poll(() => draft(page)).toEqual({ vertices: 4 });
  // Point milieu du côté nord, glissé vers le nord : un cinquième sommet.
  await dragMap(page, at(0.02, -0.004), at(0.02, 0.002));
  await expect.poll(() => draft(page)).toEqual({ vertices: 5 });
  await page.getByRole('button', { name: 'Enregistrer la forme' }).click();
  await expect.poll(() => draft(page)).toBeNull();

  // Forme enregistrée : on la retrouve en la modifiant de nouveau, puis on abandonne.
  await clickMapAt(page, INSIDE);
  await zonePopup(page).getByRole('button', { name: 'Modifier la forme' }).click();
  await expect.poll(() => draft(page)).toEqual({ vertices: 5 });
  await page
    .getByRole('status')
    .filter({ hasText: 'Glissez' })
    .getByRole('button', { name: 'Annuler', exact: true })
    .click();
  await expect.poll(() => draft(page)).toBeNull();

  await clickMapAt(page, INSIDE);
  await zonePopup(page).getByRole('button', { name: 'Supprimer' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Supprimer la zone' });
  await expect(confirm).toContainText('À éviter');
  await confirm.getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(async () => (await zones(page)).length).toBe(0);
});

test('tablette : un sommet se glisse au doigt sans déplacer la carte', async ({ page }) => {
  await tripWithLouvre(page);
  await drawRectangle(page);
  const create = page.getByRole('dialog', { name: 'Nouvelle zone' });
  await create.getByLabel('Titre').fill('Au doigt');
  await create.getByRole('button', { name: 'Créer la zone' }).click();
  await expect.poll(async () => (await zones(page)).length).toBe(1);

  await clickMapAt(page, INSIDE);
  await zonePopup(page).getByRole('button', { name: 'Modifier la forme' }).click();
  await expect.poll(() => draft(page)).toEqual({ vertices: 4 });
  const project = () =>
    page.evaluate((p) => (window as MapTestWindow).__mapProjectForTests?.(p), CORNERS[1]!);
  const before = await project();
  // Point milieu du côté est, glissé vers l'est : un cinquième sommet, la carte reste en place.
  await touchDragMap(page, at(0.03, -0.01), at(0.04, -0.01));
  await expect.poll(() => draft(page)).toEqual({ vertices: 5 });
  expect(await project()).toEqual(before);
});
