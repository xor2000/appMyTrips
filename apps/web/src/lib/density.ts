/**
 * Taille des lieux dans la liste d'un jour : « Normal » (cartes avec type, durée et horaires) ou
 * « Compact » (lignes fines au format des idées). Choisie par les boutons sous la barre du temps,
 * mémorisée dans le navigateur (par appareil), commune à tous les jours et aux deux affichages.
 */
export const DENSITIES = [
  { id: 'normal', label: 'Normal' },
  { id: 'compact', label: 'Compact' },
] as const;

export type DensityId = (typeof DENSITIES)[number]['id'];

export const DENSITY_KEY = 'mytrips.density';

type DensityStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): DensityStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Taille mémorisée ; « normal » s'il n'y en a pas, si elle est inconnue ou si le stockage est bloqué. */
export function readDensity(storage: DensityStorage | null = defaultStorage()): DensityId {
  try {
    const value = storage?.getItem(DENSITY_KEY) ?? null;
    return DENSITIES.some((d) => d.id === value) ? (value as DensityId) : 'normal';
  } catch {
    return 'normal';
  }
}

/** Mémorise la taille (sans effet si le stockage est bloqué). */
export function saveDensity(id: DensityId, storage: DensityStorage | null = defaultStorage()) {
  try {
    storage?.setItem(DENSITY_KEY, id);
  } catch {
    // Stockage indisponible : le choix vaut pour cette visite seulement.
  }
}
