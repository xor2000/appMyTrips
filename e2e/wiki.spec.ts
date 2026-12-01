import { expect, test, type Page } from '@playwright/test';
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
  await context.route('https://*.tile.openstreetmap.fr/**', (route) => route.abort());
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

test('« À propos » : histoire du lieu dans la découverte et dans la fenêtre du lieu', async ({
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

  // Étape ajoutée par la recherche (sans Wikidata) : article retrouvé par son nom.
  await explore.getByRole('button', { name: 'Retour au jour' }).click();
  await page
    .getByTestId('day-timeline')
    .getByRole('button', { name: /Musée du Louvre Musée/ })
    .click();
  await page.getByTestId('step-popup').getByRole('button', { name: 'Modifier' }).click();
  const editor = page.getByRole('dialog', { name: 'Modifier l’étape' });
  const toggle = editor.getByRole('button', { name: 'À propos' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(editor.getByTestId('place-about')).toContainText('Ieoh Ming Pei');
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
