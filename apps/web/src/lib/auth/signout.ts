import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { logout } from '#lib/api.ts';
import { resetTripList } from '#lib/trips/tripList.svelte.ts';
import { session } from './session.svelte.ts';

/**
 * Déconnexion (menu du profil et page « Mon compte ») : ferme la session, efface la liste des
 * voyages de l'en-tête (elle appartient au compte), puis renvoie vers la connexion.
 * Lève une erreur si la session n'a pas pu être fermée.
 */
export async function signOut() {
  await logout();
  session.me = null;
  resetTripList();
  await goto(resolve('/connexion'), { replaceState: true });
}
