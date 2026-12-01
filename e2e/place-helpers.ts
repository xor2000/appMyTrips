import { expect, type Locator, type Page } from '@playwright/test';
import { PLACES } from './mock-places.mjs';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Lieu des services factices dont le nom contient `query` (comme la recherche factice). */
export function mockPlace(query: string) {
  const place = PLACES.find((p) => norm(p.name).includes(norm(query)));
  if (!place) throw new Error(`Aucun lieu factice ne correspond à « ${query} »`);
  return place;
}

/** Onglet `name` d'une fenêtre à onglets (fenêtre du lieu, fiche « Informations »). */
export async function showTab(dialog: Locator, name: string) {
  await dialog.getByRole('tab', { name, exact: true }).click();
}

/**
 * Fenêtre « Ajouter un lieu » ouverte : saisit les coordonnées du lieu factice `query` et les
 * valide. Le géocodage inverse factice renvoie ce lieu (nom, type, référence OSM).
 */
export async function chooseMockPlaceByCoords(dialog: Locator, query: string) {
  const place = mockPlace(query);
  await dialog.getByLabel('Latitude').fill(`${place.lat}, ${place.lng}`);
  await dialog.getByRole('button', { name: 'Utiliser ce point' }).click();
}

/**
 * Ajoute un lieu par le bouton « Ajouter un lieu » de la carte : coordonnées du lieu factice (la fenêtre
 * n'a plus de recherche), puis la fenêtre « Nouveau lieu » complétée et validée. Par défaut, dans
 * le jour affiché ; `day` choisit un autre jour (1 pour J1) ou les idées.
 */
export async function addPlaceViaMap(
  page: Page,
  query: string,
  result: string | RegExp,
  options: { day?: number | 'idées' } = {},
) {
  await page.getByRole('button', { name: 'Ajouter un lieu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un lieu' });
  await chooseMockPlaceByCoords(dialog, query);
  const form = page.getByRole('dialog', { name: 'Nouveau lieu' });
  await expect(form.getByLabel('Nom du lieu')).toHaveValue(result);
  if (options.day !== undefined) await showTab(form, 'Organisation');
  if (options.day === 'idées') {
    await form.getByLabel(/^Jour/).selectOption({ label: 'Idées (pas encore placé)' });
  } else if (options.day !== undefined) {
    await form.getByLabel(/^Jour/).selectOption({ index: options.day - 1 });
  }
  await form.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(form).toHaveCount(0);
}
