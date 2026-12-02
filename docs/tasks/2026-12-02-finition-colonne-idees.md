# Finition de la colonne des idées

- Date : 2026-12-02
- Type : finition (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable polish` sur la colonne des idées)

## Demande

Passage de finition complet sur la colonne « Idées » (`IdeasPanel`), dans « Liste et carte » et en
« Plein écran ».

## Constats

Idées importées de My Maps dans un dossier, deux idées libres et un dossier vide ; captures à
1280 × 900, 820 × 1100 et en « Plein écran ».

- En-tête : les boutons « Google My Maps » et « Nouveau dossier d'idées » n'avaient ni la même
  taille ni la même hauteur. La classe `add` (30 px) était locale à `IdeasPanel` et ne
  s'appliquait pas au bouton rendu par `MyMapsMenu` (36 px).
- Icône ampoule du titre lue par les lecteurs d'écran (pas d'`aria-hidden`).
- État vide au tutoiement (« Note ici…, puis glisse-les… »), alors que l'interface vouvoie
  (« Glissez des étapes ici. », « Choisissez… ») ; même écart dans l'état vide d'un jour
  (`Timeline`). En lecture seule, la consigne s'affichait alors qu'on ne peut rien faire.
- « Plein écran » : dans la colonne étroite, le nombre d'étapes d'un dossier au nom long passait
  sur deux lignes (« 6 / étapes »).

## Ce qui a été fait

- `IdeasPanel.svelte` : les deux boutons de l'en-tête à 30 px par `.tools :global(.icon-btn)`
  (classe `add` retirée) ; ampoule `aria-hidden` ; état vide « Aucune idée pour l'instant. »,
  suivi en édition seulement de « Notez ici les lieux à voir, puis glissez-les dans un jour. ».
- `Timeline.svelte` : état vide d'un jour au vouvoiement (« Ajoutez un lieu… ou glissez ici… »).
- `GroupCard.svelte` : nombre d'étapes et horaires du dossier d'un seul tenant (`nowrap`), le nom
  seul passe à la ligne.
- `IdeasPanel.test.ts` : état vide au vouvoiement en édition, sans consigne en lecture seule.

## Décisions et pourquoi

- **Vouvoiement** : c'est la forme de toutes les autres consignes de l'interface ; la consigne du
  jour vide, voisine, est alignée en même temps.
- **Pas de consigne en lecture seule** : un lecteur ne peut ni noter ni glisser d'idée.
- **Boutons à 30 px** (et non 36 px) : taille voulue par l'en-tête compact des idées, désormais
  appliquée aux deux.

## Bugs et pièges rencontrés

- Svelte retire les espaces en bord de bloc `{#if}` (même une entité `&#32;`) : « l'instant.Notez »
  collés ; `{' '}` est refusé par ESLint (`svelte/no-useless-mustaches`). Texte de l'état vide
  dérivé (`emptyText`) selon `canEdit`.
- Une classe passée à un composant enfant (`buttonClass="icon-btn add"`) n'est pas stylée par les
  règles locales du parent : passer par `:global` sous un sélecteur local.

## Tests et vérifications

- TDD : deux tests de `IdeasPanel.test.ts` vus en échec avant la correction.
- Captures avant et après (spec Playwright temporaire, supprimé) : vide, rempli, survol, focus
  des outils et d'une idée, « Plein écran », tablette.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
