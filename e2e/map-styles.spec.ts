import { expect, test } from '@playwright/test';
import type { MapTestWindow } from './map-helpers';

/** Style de carte minimal : les e2e ne dépendent pas des serveurs de tuiles. */
const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#dfe9e4' } }],
};

const uniqueName = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

test('fond de carte : liste qui s’ouvre en bas à droite, satellite chargé, retour au plan', async ({
  page,
  context,
}) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: EMPTY_STYLE })
      : route.abort(),
  );
  await context.route('https://*.tile.opentopomap.org/**', (route) => route.abort());
  let osmfrTiles = 0;
  await context.route('https://*.tile.openstreetmap.fr/**', (route) => {
    osmfrTiles += 1;
    return route.abort();
  });
  let satelliteTiles = 0;
  await context.route('https://server.arcgisonline.com/**', (route) => {
    satelliteTiles += 1;
    return route.abort();
  });

  const name = uniqueName('Satellite');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  // Comme la maquette de référence : un bouton « Fond de carte » en bas à droite de la carte,
  // qui ouvre la liste des fonds au-dessus de lui.
  const map = page.getByTestId('trip-map');
  const picker = map.getByRole('button', { name: 'Fond de carte' });
  await expect(picker).toBeVisible();
  await expect(map.getByRole('group', { name: 'Fond de carte' })).toHaveCount(0);
  const mapBox = await map.boundingBox();
  const pickerBox = await picker.boundingBox();
  expect(mapBox && pickerBox).toBeTruthy();
  expect(mapBox!.x + mapBox!.width - (pickerBox!.x + pickerBox!.width)).toBeLessThan(40);
  expect(pickerBox!.y).toBeGreaterThan(mapBox!.y + mapBox!.height / 2);

  const choose = async (label: string) => {
    await picker.click();
    const menu = page.getByRole('menu', { name: 'Choix du fond de carte' });
    await expect(menu).toBeVisible();
    // La liste s'ouvre au-dessus du bouton.
    expect(((await menu.boundingBox())?.y ?? 0) + 1).toBeLessThan(pickerBox!.y);
    // exact : « Plan » correspond sinon aussi à « Plan OSM France ».
    await menu.getByRole('menuitemradio', { name: label, exact: true }).click();
    await expect(menu).toHaveCount(0);
  };
  const checked = async () => {
    await picker.click();
    const name = await page
      .getByRole('menuitemradio', { checked: true })
      .textContent()
      .then((t) => t?.trim());
    await page.keyboard.press('Escape');
    return name;
  };

  expect(await checked()).toBe('Plan');
  expect(satelliteTiles).toBe(0);

  await choose('Satellite');
  expect(await checked()).toBe('Satellite');
  // Le style hybride a bien été appliqué : la carte demande les tuiles d'imagerie.
  await expect.poll(() => satelliteTiles).toBeGreaterThan(0);

  // Plan OSM France : tuiles raster d'OpenStreetMap France.
  expect(osmfrTiles).toBe(0);
  await choose('Plan OSM France');
  expect(await checked()).toBe('Plan OSM France');
  await expect.poll(() => osmfrTiles).toBeGreaterThan(0);

  await choose('Plan');
  expect(await checked()).toBe('Plan');
});

test('calque des sentiers de randonnée : affiché par-dessus le fond, puis retiré', async ({
  page,
  context,
}) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: EMPTY_STYLE })
      : route.abort(),
  );
  await context.route('https://*.tile.opentopomap.org/**', (route) => route.abort());
  let hikingTiles = 0;
  await context.route('https://tile.waymarkedtrails.org/**', (route) => {
    hikingTiles += 1;
    return route.abort();
  });

  const name = uniqueName('Randonnée');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  const hasLayer = (id: string) =>
    page.evaluate((layer) => (window as MapTestWindow).__mapHasLayerForTests?.(layer), id);
  const map = page.getByTestId('trip-map');
  await expect(map).toHaveAttribute('data-hiking', 'false');
  await map.getByRole('button', { name: 'Fond de carte' }).click();
  const box = page.getByRole('menuitemcheckbox', { name: 'Sentiers de randonnée' });
  await box.click();
  await expect(box).toHaveAttribute('aria-checked', 'true');
  await expect(map).toHaveAttribute('data-hiking', 'true');
  await expect.poll(() => hikingTiles).toBeGreaterThan(0);

  // Le calque survit à un changement de fond.
  await page.getByRole('menuitemradio', { name: 'Topo', exact: true }).click();
  await expect(map).toHaveAttribute('data-hiking', 'true');
  await expect.poll(() => hasLayer('overlay-hiking')).toBe(true);

  await map.getByRole('button', { name: 'Fond de carte' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Sentiers de randonnée' }).click();
  await expect(map).toHaveAttribute('data-hiking', 'false');
  await expect.poll(() => hasLayer('overlay-hiking')).toBe(false);
});

test('nouveaux fonds et calques : Plan IGN, feux actifs, danger d’incendie, radar de pluie', async ({
  page,
  context,
}) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: EMPTY_STYLE })
      : route.abort(),
  );
  const hits = { ign: 0, gibs: 0, effis: 0, radar: 0 };
  await context.route('https://data.geopf.fr/**', (route) => {
    hits.ign += 1;
    return route.abort();
  });
  await context.route('https://gibs.earthdata.nasa.gov/**', (route) => {
    hits.gibs += 1;
    return route.abort();
  });
  await context.route('https://maps.effis.emergency.copernicus.eu/**', (route) => {
    hits.effis += 1;
    return route.abort();
  });
  await context.route('https://api.rainviewer.com/**', (route) =>
    route.fulfill({
      json: {
        host: 'https://tilecache.rainviewer.com',
        radar: { past: [{ path: '/v2/radar/e2e' }] },
      },
    }),
  );
  await context.route('https://tilecache.rainviewer.com/**', (route) => {
    hits.radar += 1;
    return route.abort();
  });

  const name = uniqueName('Calques');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  const hasLayer = (id: string) =>
    page.evaluate((layer) => (window as MapTestWindow).__mapHasLayerForTests?.(layer), id);
  const map = page.getByTestId('trip-map');
  await map.getByRole('button', { name: 'Fond de carte' }).click();
  await page.getByRole('menuitemradio', { name: 'Plan IGN (France)' }).click();
  await expect.poll(() => hits.ign).toBeGreaterThan(0);

  await map.getByRole('button', { name: 'Fond de carte' }).click();
  for (const label of ['Feux actifs (satellite)', 'Danger d’incendie (Europe)', 'Radar de pluie']) {
    const box = page.getByRole('menuitemcheckbox', { name: label });
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'true');
  }
  await expect(map).toHaveAttribute('data-overlays', 'fires fireDanger radar');
  await expect.poll(() => hasLayer('overlay-fires')).toBe(true);
  await expect.poll(() => hasLayer('overlay-radar')).toBe(true);
  await expect.poll(() => hits.gibs).toBeGreaterThan(0);
  await expect.poll(() => hits.effis).toBeGreaterThan(0);
  await expect.poll(() => hits.radar).toBeGreaterThan(0);
});
