import { expect, test, type Page } from '@playwright/test';
import { addPlaceViaMap, showTab } from './place-helpers';
import { clickMapAt, type MapTestWindow } from './map-helpers';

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
  await context.route('https://*.tile.openstreetmap.fr/**', (route) => route.abort());
  // Prévisions factices (appelées par le navigateur) : l'onglet « Météo » ne dépend pas du réseau.
  await context.route('https://api.open-meteo.com/**', (route) => {
    const time = [0, 1, 2, 3].map((d) =>
      new Date(Date.now() + d * 864e5).toISOString().slice(0, 10),
    );
    return route.fulfill({
      json: {
        daily: {
          time,
          weather_code: [1, 2, 3, 61],
          temperature_2m_max: [21, 22, 20, 18],
          temperature_2m_min: [12, 13, 12, 11],
          precipitation_probability_max: [0, 10, 20, 70],
        },
      },
    });
  });
  await context.route('https://air-quality-api.open-meteo.com/**', (route) => route.abort());
});

const uniqueName = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

/** Voyage avec le Louvre en J1 (Photon factice) : la carte se centre dessus. */
async function tripCenteredOnLouvre(page: Page) {
  const name = uniqueName('Infos');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-12');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: /J1/ }).click();
  await addPlaceViaMap(page, 'Louvre', /Musée du Louvre/);
  await expect(page.locator('.map-marker', { hasText: '1' })).toBeVisible();
}

test('« À propos » dans la découverte ; fiche « Informations » depuis l’info-bulle d’une étape', async ({
  page,
}) => {
  await tripCenteredOnLouvre(page);
  await page.getByRole('button', { name: 'Explorer' }).click();
  const explore = page.getByRole('region', { name: 'Explorer' });
  await explore
    .getByRole('group', { name: 'Catégories' })
    .getByRole('button', { name: /Musées/ })
    .click();
  const list = explore.getByRole('group', { name: 'Lieux trouvés' });
  await list.getByRole('button', { name: /^Musée du Louvre/ }).click();

  // Lieu OSM avec entité Wikidata : résumé, classement, faits, lieux proches.
  const about = explore.getByTestId('place-about');
  await expect(about).toContainText('le plus grand musée d’art du monde');
  await expect(about).toContainText('Monument historique classé');
  await expect(about.getByTestId('place-facts')).toContainText('1793');
  await expect(about.getByTestId('place-facts')).toContainText('Ieoh Ming Pei');
  await expect(about.getByRole('link', { name: 'Jardin des Tuileries' })).toBeVisible();
  await expect(about.getByRole('link', { name: 'Lire sur Wikipédia' })).toHaveAttribute(
    'href',
    'https://fr.wikipedia.org/wiki/Mus%C3%A9e_du_Louvre',
  );

  // Étape ajoutée par la recherche (sans Wikidata) : la fenêtre du lieu n'a plus d'« À propos ».
  await explore.getByRole('button', { name: 'Retour au jour' }).click();
  const stepButton = page
    .getByTestId('day-timeline')
    .getByRole('button', { name: /Musée du Louvre Musée/ });
  await stepButton.click();
  const popup = page.getByTestId('step-popup');
  await expect(popup.locator('.actions button')).toHaveText([
    'Modifier',
    'Supprimer',
    'Informations',
  ]);
  await popup.getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  await expect(editor.getByRole('tab')).toHaveText(['Le lieu', 'Organisation']);
  await expect(editor.getByText('À propos')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Annuler' }).click();

  // Fiche « Informations » : article retrouvé par le nom, tags OSM de l'étape (N1000).
  await stepButton.click();
  await popup.getByRole('button', { name: 'Informations' }).click();
  const info = page.getByRole('dialog', { name: 'Musée du Louvre' });
  await expect(info.getByRole('tab')).toHaveText([
    'Présentation',
    'Histoire',
    'Photos',
    'Infos pratiques',
    'Météo',
  ]);
  await expect(info).toContainText('Musée d’art à Paris');
  await expect(info.getByRole('link', { name: /Site officiel/ })).toHaveAttribute(
    'href',
    'https://www.louvre.fr',
  );

  // Introduction de l'article en « Présentation », sa section « Histoire » dans l'onglet.
  await expect(info.getByRole('tabpanel', { name: 'Présentation' })).toContainText(
    'le plus grand musée d’art du monde',
  );
  await showTab(info, 'Histoire');
  await expect(info.getByRole('tabpanel', { name: 'Histoire' })).toContainText('Ieoh Ming Pei');
  await expect(info.getByRole('tabpanel', { name: 'Histoire' })).toContainText(
    'Le palais du Louvre devient un musée en 1793.',
  );

  await showTab(info, 'Photos');
  const photos = info.getByRole('tabpanel', { name: 'Photos' });
  await expect(photos.getByRole('figure')).toHaveCount(2);
  await expect(photos.getByRole('figure').first()).toContainText('Anne · CC BY-SA 4.0');

  await showTab(info, 'Infos pratiques');
  const practical = info.getByRole('tabpanel', { name: 'Infos pratiques' });
  await expect(practical.getByRole('link', { name: '+33 1 40 20 50 50' })).toBeVisible();
  await expect(practical).toContainText('22 EUR');
  await expect(practical).toContainText('Accessible en fauteuil roulant');
  await expect(practical.getByRole('link', { name: /Guide Wikivoyage : Paris/ })).toBeVisible();

  // La fiche se ferme ; la carte reste utilisable.
  await info.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(info).toHaveCount(0);
});

test('lieu d’Explorer : « Informations » et « Ajouter… » préremplie avec l’entité Wikidata', async ({
  page,
}) => {
  await tripCenteredOnLouvre(page);
  await page.getByRole('button', { name: 'Explorer' }).click();
  const explore = page.getByRole('region', { name: 'Explorer' });
  await explore
    .getByRole('group', { name: 'Catégories' })
    .getByRole('button', { name: /Incontournables/ })
    .click();
  const list = explore.getByRole('list', { name: 'Incontournables' });
  await list.getByRole('listitem', { name: 'Tour Eiffel' }).getByRole('button').first().click();
  const popup = page.getByTestId('poi-popup');
  await expect(popup.locator('.actions button')).toHaveText([
    'Ajouter…',
    'Aux idées',
    'Informations',
  ]);
  await popup.getByRole('button', { name: 'Informations' }).click();
  const info = page.getByRole('dialog', { name: 'Tour Eiffel' });
  await expect(info).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(info).toHaveCount(0);

  await list.getByRole('listitem', { name: 'Tour Eiffel' }).getByRole('button').first().click();
  await popup.getByRole('button', { name: 'Ajouter…' }).click();
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await expect(form.getByLabel('Nom du lieu')).toHaveValue('Tour Eiffel');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(list.getByRole('listitem', { name: 'Tour Eiffel' })).toContainText('Déjà ajouté');
});

test('incontournables : liste classée, portée, ajout aux idées par le menu contextuel', async ({
  page,
}) => {
  await tripCenteredOnLouvre(page);
  await page.getByRole('button', { name: 'Explorer' }).click();
  const explore = page.getByRole('region', { name: 'Explorer' });
  await explore
    .getByRole('group', { name: 'Catégories' })
    .getByRole('button', { name: /Incontournables/ })
    .click();

  const list = explore.getByRole('list', { name: 'Incontournables' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').first()).toContainText('Musée du Louvre');
  await expect(
    list.getByRole('listitem', { name: 'Cathédrale Notre-Dame de Paris' }),
  ).toContainText('Patrimoine mondial');
  await expect(explore.getByRole('link', { name: 'Guide Wikivoyage de Paris' })).toBeVisible();

  await list.getByRole('listitem', { name: 'Tour Eiffel' }).click({ button: 'right' });
  await page
    .getByRole('menu', { name: 'Tour Eiffel', exact: true })
    .getByRole('menuitem', { name: 'Ajouter aux idées' })
    .click();
  await expect(list.getByRole('listitem', { name: 'Tour Eiffel' })).toContainText('Déjà ajouté');

  // Portée Région : plus de lieux (rayon de 80 km).
  await explore.getByRole('radiogroup', { name: 'Portée' }).getByText('Région').click();
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(list.getByRole('listitem', { name: 'Château de Versailles' })).toBeVisible();

  // Une catégorie quitte les incontournables.
  await explore
    .getByRole('group', { name: 'Catégories' })
    .getByRole('button', { name: /Musées/ })
    .click();
  await expect(explore.getByRole('list', { name: 'Incontournables' })).toHaveCount(0);
  await expect(
    explore.getByRole('group', { name: 'Lieux trouvés' }).getByRole('listitem'),
  ).toHaveCount(3);
});

test('fiche « Informations » : « Centrer sur la carte » ferme la fiche sans erreur', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Erreurs de la page (les tuiles interceptées donnent « Failed to load resource » : ignorées).
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
      errors.push(m.text());
    }
  });
  await tripCenteredOnLouvre(page);
  await page.locator('.map-marker', { hasText: '1' }).click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Informations' }).click();
  const info = page.getByRole('dialog', { name: 'Musée du Louvre' });
  await info.getByRole('button', { name: 'Centrer sur la carte' }).click();
  await expect(info).toHaveCount(0);
  // Page toujours affichée (pas de page d'erreur 500), sans erreur.
  await expect(page.locator('.map-marker', { hasText: '1' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '500' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('fiche « Informations » : lieu nommé dans une autre langue, retrouvé par les libellés Wikidata', async ({
  page,
}) => {
  await tripCenteredOnLouvre(page);
  // Renommer le lieu efface son entité : la fiche le cherche par son nom.
  await page.locator('.map-marker', { hasText: '1' }).click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  await editor.getByLabel('Nom du lieu').fill('Museo del Louvre');
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor).toHaveCount(0);

  await page.locator('.map-marker', { hasText: '1' }).click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Informations' }).click();
  const info = page.getByRole('dialog', { name: 'Museo del Louvre' });
  await expect(info).toContainText('Musée d’art à Paris');
  await expect(info.getByRole('link', { name: /Site officiel/ })).toHaveAttribute(
    'href',
    'https://www.louvre.fr',
  );
});

test('fiche « Informations » : lieu choisi sur la carte et nommé autrement, retrouvé parmi les entités Wikidata proches', async ({
  page,
}) => {
  await tripCenteredOnLouvre(page);
  // Lieu choisi sur la carte (sans élément OSM relié à Wikidata), nommé comme un alias espagnol
  // (« Pirámides del Louvre ») mais comme aucun titre français : seule la recherche des entités
  // Wikidata autour du point le retrouve.
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await dialog.getByRole('button', { name: 'Choisir sur la carte' }).click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => typeof (window as MapTestWindow).__mapProjectForTests))
    .toBe('function');
  // Carte immobile avant de cliquer : sinon le clic peut se perdre.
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
  await form.getByLabel('Nom du lieu').fill('Les Pyramides du Louvre');
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(form).toHaveCount(0);

  await page.locator('.map-marker', { hasText: '2' }).click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Informations' }).click();
  const info = page.getByRole('dialog', { name: 'Les Pyramides du Louvre' });
  await expect(info).toContainText('Musée d’art à Paris');
});
