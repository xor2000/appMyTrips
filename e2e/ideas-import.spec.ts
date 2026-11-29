import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addPlaceViaMap } from './place-helpers';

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
const ideas = (page: Page) => page.getByRole('region', { name: 'Idées' });

/** Extrait d'un export CSV réel de Google My Maps : 6 points et une ligne (ignorée). */
const CSV = readFileSync(new URL('./fixtures/mymaps-parcours-bd.csv', import.meta.url));

async function tripOnDay1(page: Page) {
  const name = uniqueName('Import');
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

/** Encart sous la barre du temps du jour affiché (tailles, Google My Maps, nouveau dossier). */
const dayTools = (page: Page) => page.getByTestId('day-under-bar').first();

/** Menu « Google My Maps » (idées ou jour), puis l'entrée choisie. */
async function myMaps(scope: Locator, page: Page, action: RegExp) {
  await scope.getByRole('button', { name: 'Google My Maps' }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

async function importCsv(page: Page, scope = ideas(page)) {
  await myMaps(scope, page, /Importer depuis Google My Maps/);
  const dialog = page.getByRole('dialog', { name: 'Importer depuis Google My Maps' });
  await dialog.getByLabel(/Fichier exporté/).setInputFiles({
    name: 'Bruxelles- Parcours BD.csv',
    mimeType: 'text/csv',
    buffer: CSV,
  });
  await expect(dialog.getByRole('status')).toContainText('6 lieux trouvés');
  await expect(dialog.getByRole('status')).toContainText('1 élément ignoré');
  return dialog;
}

test('import My Maps : nouveau dossier d’idées nommé d’après le fichier, lieux dans l’ordre', async ({
  page,
}) => {
  await tripOnDay1(page);
  const dialog = await importCsv(page);
  await expect(dialog.getByLabel('Importer dans')).toHaveValue('new');
  await expect(dialog.getByLabel('Nom du nouveau dossier')).toHaveValue('Bruxelles- Parcours BD');
  await dialog.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const folder = ideas(page).getByTestId('group-card');
  await expect(folder).toContainText('Bruxelles- Parcours BD');
  await expect(folder.getByTestId('step-card')).toHaveText([
    /Astérix et Obélix/,
    /Billy the Cat/,
    /Blake & Mortimer/,
    /Blondin et Cirage/,
    /Bob et Bobette/,
    /Boule et Bill/,
  ]);
  // Lien de l'image de la description gardé dans les notes.
  await folder.getByRole('button', { name: /Boule et Bill/ }).click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  await expect(editor.getByLabel('Notes')).toHaveValue(/BOULE-et-BILL\.RUE_DU_CHEVREUIL/);
});

test('import My Maps dans un dossier d’idées existant', async ({ page }) => {
  await tripOnDay1(page);
  await ideas(page).getByRole('button', { name: 'Nouveau dossier d’idées' }).click();
  const groupDialog = page.getByRole('dialog', { name: 'Nouveau dossier' });
  await groupDialog.getByLabel('Nom du dossier').fill('À voir');
  await groupDialog.getByRole('button', { name: 'Créer le dossier' }).click();
  await expect(ideas(page).getByTestId('group-card')).toHaveCount(1);

  const dialog = await importCsv(page);
  await dialog.getByLabel('Importer dans').selectOption({ label: 'Dossier « À voir »' });
  await expect(dialog.getByLabel('Nom du nouveau dossier')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(ideas(page).getByTestId('group-card')).toHaveCount(1);
  await expect(ideas(page).getByTestId('group-card').getByTestId('step-card')).toHaveCount(6);
});

test('idées en lignes fines (nom seul) ; curseur « main » sur les lieux, comme sur les trajets', async ({
  page,
}) => {
  await tripOnDay1(page);
  await (await importCsv(page)).getByRole('button', { name: 'Importer', exact: true }).click();
  const idea = ideas(page).getByTestId('step-card').first();
  await expect(idea).toBeVisible();
  const box = await idea.boundingBox();
  expect(box!.height).toBeLessThanOrEqual(26);
  await expect(idea.locator('.meta')).toHaveCSS('position', 'absolute');

  await addPlaceViaMap(page, 'Louvre', 'Musée du Louvre');
  for (const layout of ['Liste et carte', 'Plein écran']) {
    await page.getByRole('button', { name: layout, exact: true }).click();
    const card = page.getByTestId('day-timeline').getByTestId('step-card').first();
    await expect(card).toBeVisible();
    await expect(card.getByRole('button').first()).toHaveCSS('cursor', 'pointer');
    await expect(ideas(page).getByTestId('step-card').first().getByRole('button')).toHaveCSS(
      'cursor',
      'pointer',
    );
  }
});

test('import My Maps dans un jour : bouton de l’encart du jour, lieux à la fin du jour', async ({
  page,
}) => {
  await tripOnDay1(page);
  const dialog = await importCsv(page, dayTools(page));
  await expect(dialog.getByText(/ajoutés à la fin de/)).toBeVisible();
  await dialog.getByLabel('Importer dans').selectOption({ label: 'Le jour, sans dossier' });
  await dialog.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('day-timeline').getByTestId('step-card')).toHaveCount(6);
  await expect(ideas(page).getByTestId('step-card')).toHaveCount(0);
});

test('export My Maps : fichier KML des idées, puis du jour numéroté', async ({ page }) => {
  await tripOnDay1(page);
  await (await importCsv(page)).getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(ideas(page).getByTestId('step-card')).toHaveCount(6);

  await myMaps(ideas(page), page, /Exporter vers Google My Maps/);
  let dialog = page.getByRole('dialog', { name: 'Exporter vers Google My Maps' });
  await expect(dialog.getByText('Idées · 6 lieux')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /Tracés des trajets/ })).toHaveCount(0);
  let download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Télécharger le KML' }).click();
  let file = await download;
  expect(file.suggestedFilename()).toMatch(/-idees.kml$/);
  let kml = readFileSync(await file.path(), 'utf8');
  expect(kml).toContain('<kml');
  // Nom complet du fichier, « & » échappé en XML.
  expect(kml).toContain('<name>Astérix et Obélix - Goscinny &amp; Uderzo</name>');
  await expect(dialog).toHaveCount(0);

  await addPlaceViaMap(page, 'Louvre', 'Musée du Louvre');
  await myMaps(dayTools(page), page, /Exporter vers Google My Maps/);
  dialog = page.getByRole('dialog', { name: 'Exporter vers Google My Maps' });
  await dialog.getByRole('checkbox', { name: /Numéroter/ }).check();
  download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Télécharger le KML' }).click();
  file = await download;
  expect(file.suggestedFilename()).toMatch(/-2026-07-10.kml$/);
  kml = readFileSync(await file.path(), 'utf8');
  expect(kml).toContain('<name>1. Musée du Louvre</name>');
  expect(kml).not.toContain('Astérix');
});
