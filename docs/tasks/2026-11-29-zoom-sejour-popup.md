# Barre de défilement à 80 / 90 % et marqueur « H » sans popup

- Date : 2026-11-29
- Type : correction
- Issue : aucune

## Demande

1. Un repère « H » sans nom, absent de la liste des lieux, reste toujours sur la carte : qu'est-ce ?
2. En taille d'affichage 80 ou 90 %, la page devient plus haute que l'écran (barre de défilement verticale).

## Ce qui a été fait

- **« H »** = un **séjour** (hébergement, table `stays`), pas une étape. Son marqueur portait le nom en
  info-bulle seulement, et un clic n'ouvrait rien (`popupFor` renvoyait null) ; la liste ne le montre
  que sur ses jours (carte de séjour), jamais sur « Tout le voyage ». Désormais un clic ouvre une popup
  « Hébergement » : nom, adresse, arrivée et départ, notes, météo, « Modifier » (fenêtre « Modifier le
  séjour », qui permet aussi de le supprimer). `stayPopupContent` (`lib/map/popups.ts`),
  `stayIdOfKey` (`lib/map/points.ts`), branchement dans `popupFor` de la page voyage.
- **Zoom** : `global.css` ne divise plus la hauteur de `<html>` par le zoom.

## Décisions et pourquoi

- Popup en lecture plus « Modifier » seulement (pas de « Supprimer » direct) : la fenêtre du séjour
  a déjà la suppression, avec sa confirmation.
- Météo du jour affiché, sinon du jour d'arrivée.

## Bugs et pièges rencontrés

- **Zoom CSS standard** (Chromium 128+) : sur `<html>` zoomé, `height: 100%` se résout sur l'écran
  sans être réduit par le zoom. L'ancien `calc(100% / zoom)` (écrit pour l'ancien zoom) donnait
  125 % (80 %) ou 111 % (90 %) de la hauteur de l'écran : 100 px de trop à 90 % sur 900 px.

## Tests et vérifications

- TDD : `popups.test.ts` (popup du séjour, lecture seule), `points.test.ts` (`stayIdOfKey`) vus en
  échec puis au vert ; e2e `header.spec.ts` (80 et 90 % : aucun défilement, page remplie jusqu'en
  bas) vu en échec (100 px) puis au vert ; e2e `new-place.spec.ts` (clic sur « H » en « Tout le
  voyage », popup, « Modifier le séjour »).
- `pnpm lint`, `pnpm typecheck`, tests web (537), `pnpm build` au vert ; e2e complet : 108 passés.

## Revue

- Auto-revue : changement court (CSS d'une ligne, une fonction de popup, un branchement) ; revue
  indépendante non lancée.

## Reste à faire

- Rien.
