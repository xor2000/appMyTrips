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
});

const uniqueName = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

async function tripWithTwoPlaces(page: Page) {
  const name = uniqueName('Taille');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-11');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: /J1/ }).click();
  await addPlaceViaMap(page, 'Louvre', 'Musée du Louvre');
  await addPlaceViaMap(page, 'Eiffel', 'Tour Eiffel');
}

test('taille des lieux : « Compact » sous la barre du temps, mémorisé, retour à « Normal »', async ({
  page,
}) => {
  await tripWithTwoPlaces(page);
  const timeline = page.getByTestId('day-timeline');
  const cards = timeline.getByTestId('step-card');
  await expect(cards).toHaveCount(2);

  // Les boutons sont juste sous la barre du temps, avec la légende.
  const underBar = page.getByTestId('day-under-bar');
  const sizes = underBar.getByRole('group', { name: 'Taille des lieux' });
  await expect(sizes.getByRole('button', { name: 'Normal' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(cards.first()).not.toHaveClass(/dense/);
  const normalHeight = (await cards.first().boundingBox())!.height;

  await sizes.getByRole('button', { name: 'Compact' }).click();
  await expect(sizes.getByRole('button', { name: 'Compact' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(cards.first()).toHaveClass(/dense/);
  expect((await cards.first().boundingBox())!.height).toBeLessThan(normalHeight);
  // Heure de début gardée, trajet toujours affiché entre les deux lieux.
  await expect(cards.first().getByTestId('step-start')).toBeVisible();
  await expect(timeline.getByTestId('leg-tile')).toHaveCount(1);

  // Choix mémorisé sur l'appareil.
  await page.reload();
  await page.getByRole('tab', { name: /J1/ }).click();
  await expect(page.getByTestId('day-timeline').getByTestId('step-card').first()).toHaveClass(
    /dense/,
  );

  await page
    .getByRole('group', { name: 'Taille des lieux' })
    .getByRole('button', { name: 'Normal' })
    .click();
  await expect(page.getByTestId('day-timeline').getByTestId('step-card').first()).not.toHaveClass(
    /dense/,
  );
});
