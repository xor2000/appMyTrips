import type { TripSummary } from '@mytrips/core';
import { listTrips } from '#lib/api.ts';
import { normalizeTripSummary } from '#lib/home.ts';

/**
 * Liste des voyages de l'utilisateur, partagée par l'en-tête (liste déroulante) et par « / »
 * (choix du voyage à ouvrir). Chargée par le layout, tenue à jour par la page voyage (nom,
 * dates) et par la création ou la suppression d'un voyage.
 */
export const tripList = $state<{
  trips: TripSummary[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** Fenêtre « Nouveau voyage » ouverte (bouton « + » de l'en-tête ou écran sans voyage). */
  creating: boolean;
}>({ trips: [], status: 'idle', error: null, creating: false });

type Loader = () => Promise<TripSummary[]>;

let request = 0;

/** (Re)charge la liste ; un chargement plus ancien terminé après un plus récent est ignoré. */
export async function refreshTripList(load: Loader = listTrips): Promise<void> {
  const current = ++request;
  if (tripList.status !== 'ready') tripList.status = 'loading';
  try {
    const trips = await load();
    if (current !== request) return;
    tripList.trips = trips.map(normalizeTripSummary);
    tripList.error = null;
    tripList.status = 'ready';
  } catch (e) {
    if (current !== request) return;
    tripList.error = e instanceof Error ? e.message : String(e);
    tripList.status = 'error';
  }
}

/** Ajoute un voyage à la liste, ou remplace celui qui a le même identifiant. */
export function upsertTrip(summary: TripSummary) {
  const trip = normalizeTripSummary(summary);
  const index = tripList.trips.findIndex((t) => t.id === trip.id);
  if (index === -1) tripList.trips = [...tripList.trips, trip];
  else tripList.trips = tripList.trips.map((t, i) => (i === index ? trip : t));
}

export function removeTrip(id: string) {
  tripList.trips = tripList.trips.filter((t) => t.id !== id);
}

/** Vide la liste (déconnexion : elle appartient au compte). */
export function resetTripList() {
  request++;
  tripList.trips = [];
  tripList.status = 'idle';
  tripList.error = null;
  tripList.creating = false;
}
