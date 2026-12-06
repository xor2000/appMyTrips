import { expect, test, type Page } from '@playwright/test';
import { mockPlace } from './place-helpers';

/** Style de carte minimal : les e2e ne dépendent pas des serveurs de tuiles. */
const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'fond', type: 'background', paint: { 'background-color': '#dfe9e4' } }],
};

type FakeTool = { execute: (input: unknown, options: { signal: AbortSignal }) => Promise<string> };
declare global {
  interface Window {
    __webmcpTools: Map<string, FakeTool>;
  }
}

test.beforeEach(async ({ context }) => {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: EMPTY_STYLE })
      : route.abort(),
  );
  await context.route('https://*.tile.opentopomap.org/**', (route) => route.abort());
  // Agent factice : `document.modelContext` garde les outils enregistrés par la page (Chromium de
  // Playwright n'a pas WebMCP), retirés quand la page annule leur signal.
  await context.addInitScript(() => {
    const tools = new Map<string, FakeTool & { name: string }>();
    window.__webmcpTools = tools;
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool(tool: FakeTool & { name: string }, options?: { signal?: AbortSignal }) {
          if (tools.has(tool.name)) return Promise.reject(new Error('nom déjà pris'));
          tools.set(tool.name, tool);
          options?.signal?.addEventListener('abort', () => tools.delete(tool.name));
          return Promise.resolve();
        },
      },
    });
  });
});

const uniqueName = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
const timeline = (page: Page) => page.getByTestId('day-timeline');
const ideas = (page: Page) => page.getByRole('region', { name: 'Idées' });

/** Appelle un outil WebMCP de la page comme le ferait un agent. */
function callTool(page: Page, name: string, input: Record<string, unknown> = {}) {
  return page.evaluate(
    ([n, i]) => {
      const tool = window.__webmcpTools.get(n as string);
      if (!tool) throw new Error(`outil absent : ${n}`);
      return tool.execute(i, { signal: new AbortController().signal });
    },
    [name, input] as const,
  );
}

const toolNames = (page: Page) => page.evaluate(() => [...window.__webmcpTools.keys()].sort());

/** Identifiant renvoyé par un outil de création (« … (id : xxx). »). */
const idIn = (text: string) => /id : ([^)]+)\)/.exec(text)?.[1] ?? '';

async function newTrip(page: Page) {
  const name = uniqueName('WebMCP');
  await page.goto('/');
  await page.getByRole('button', { name: 'Nouveau voyage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouveau voyage' });
  await dialog.getByLabel('Nom du voyage').fill(name);
  await dialog.getByLabel('Du', { exact: true }).fill('2026-07-10');
  await dialog.getByLabel('Au', { exact: true }).fill('2026-07-11');
  await dialog.getByRole('button', { name: 'Créer le voyage' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: /J1/ }).click();
  await expect.poll(() => toolNames(page)).toContain('create_place');
  return name;
}

test('un agent organise le voyage par WebMCP : dossier, lieux, idée, séjour, annulation', async ({
  page,
}) => {
  const name = await newTrip(page);
  const trip = JSON.parse(await callTool(page, 'get_trip'));
  expect(trip.trip.name).toBe(name);
  expect(trip.days.map((d: { date: string }) => d.date)).toEqual(['2026-07-10', '2026-07-11']);

  // Dossier du J1, puis un lieu rangé dedans.
  const folderId = idIn(
    await callTool(page, 'create_folder', { name: 'Musées', day: '2026-07-10' }),
  );
  const louvre = mockPlace('Louvre');
  await callTool(page, 'create_place', {
    name: 'Musée du Louvre',
    type: 'museum',
    lat: louvre.lat,
    lng: louvre.lng,
    folderId,
  });
  const folder = timeline(page).getByTestId('group-card').filter({ hasText: 'Musées' });
  await expect(folder.getByTestId('step-card')).toContainText(['Musée du Louvre']);

  // Une idée, puis déplacée au J1 avant le dossier.
  const eiffel = mockPlace('Eiffel');
  const ideaId = idIn(
    await callTool(page, 'create_place', {
      name: 'Tour Eiffel',
      type: 'attraction',
      lat: eiffel.lat,
      lng: eiffel.lng,
      day: 'ideas',
    }),
  );
  await expect(ideas(page).getByTestId('step-card')).toContainText(['Tour Eiffel']);
  await callTool(page, 'move_item', { itemId: ideaId, day: '2026-07-10', before: folderId });
  await expect(ideas(page).getByTestId('step-card')).toHaveCount(0);
  await expect(timeline(page).getByTestId('step-card').first()).toContainText('Tour Eiffel');

  // Séjour d'une nuit : check-in le soir du J1.
  const hotel = mockPlace('Hôtel des Arts');
  await callTool(page, 'create_stay', {
    name: 'Hôtel des Arts',
    lat: hotel.lat,
    lng: hotel.lng,
    checkInDate: '2026-07-10',
    checkOutDate: '2026-07-11',
  });
  await expect(timeline(page).getByTestId('stay-card')).toHaveText([/Hôtel des Arts.*Check-in/]);

  // L'agent lit les horaires calculés : lieux, trajets possibles, séjour du soir.
  const j1 = JSON.parse(await callTool(page, 'get_trip')).days[0];
  expect(j1.items[0]).toMatchObject({ name: 'Tour Eiffel', arrival: '08:00', departure: '10:00' });
  expect(j1.items.at(-1)).toMatchObject({ kind: 'stay', name: 'Hôtel des Arts' });
  expect(j1.legs[0]).toMatchObject({ from: 'Tour Eiffel', to: 'Musée du Louvre', leg: null });
  expect(j1.summary).toMatchObject({ onSiteMin: expect.any(Number) });

  // Une modification par l'agent s'annule par Ctrl+Z, comme une modification à la main.
  await callTool(page, 'update_place', { placeId: ideaId, name: 'Tour Eiffel (sommet)' });
  await expect(timeline(page).getByText('Tour Eiffel (sommet)')).toBeVisible();
  await page.locator('body').press('Control+z');
  await expect(timeline(page).getByText('Tour Eiffel (sommet)')).toHaveCount(0);
  await expect(timeline(page).getByTestId('step-card').first()).toContainText('Tour Eiffel');

  // Erreur rapportée à l'agent sans rien écrire.
  await expect(callTool(page, 'delete_folder', { folderId })).rejects.toThrow(/children/);
  await callTool(page, 'delete_folder', { folderId, children: 'keep' });
  await expect(timeline(page).getByTestId('group-card')).toHaveCount(0);
  await expect(timeline(page).getByTestId('step-card')).toContainText([
    'Tour Eiffel',
    'Musée du Louvre',
  ]);
});

test('les outils WebMCP sont retirés quand on quitte la page du voyage', async ({ page }) => {
  await newTrip(page);
  expect(await toolNames(page)).toEqual(
    expect.arrayContaining(['get_trip', 'search_places', 'create_stay', 'delete_zone']),
  );
  await page.getByRole('button', { name: /^Menu du compte/ }).click();
  await page.getByRole('menuitem', { name: 'Paramètres' }).click();
  await expect(page).toHaveURL(/\/compte/);
  await expect.poll(() => toolNames(page)).toEqual([]);
});
