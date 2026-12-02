# Finition de la timeline du jour

- Date : 2026-12-02
- Type : finition (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable polish` sur la timeline du jour)

## Demande

Passage de finition complet sur la timeline du jour (affichage « Liste et carte ») : cartes
d'étape, trajets, bandeau du jour, mode « Compact ». Même branche que la finition du menu
« Fond de carte ».

## Constats (journée de 5 lieux, 3 trajets et un conflit ; 1280 × 900 et 820 × 1100)

- Une étape en conflit à heure fixe affichait « Musée d'… » : les pastilles (« Conflit +2 h 20 »,
  « 10:00 ») gardaient leur largeur et tronquaient le nom, l'information principale.
- Focus clavier d'une carte : contour à angles droits autour d'une carte arrondie (le bouton
  principal n'avait pas de rayon).
- Mode « Compact » : la ligne pointillée de la timeline traversait chaque ligne d'étape (lignes
  sans fond).
- « + trajet » au survol : la barre déborde sur les cartes voisines (voulu, pour ne rien décaler)
  mais sans ombre, elle semblait se heurter à leurs bords.

## Ce qui a été fait

- `StepCard.svelte` :
  - `.text` passe à la ligne (`flex-wrap`) : quand nom et pastilles ne tiennent plus ensemble, les
    pastilles vont sous le nom ; le type et la durée (`.meta`, base nulle, `max-width:
max-content`) remplissent la place restante sans provoquer ce passage ;
  - bouton principal à `border-radius: inherit` : le focus suit les coins de la carte ;
  - variante compacte : fond `--row-bg` (transparent par défaut) et survol mêlé à ce fond.
- `Timeline.svelte` : `--row-bg: var(--surface)` ; `GroupCard.svelte` : `--row-bg` = fond teinté
  du dossier. La colonne des idées, sans pointillé, reste transparente.
- `LegTile.svelte` : ombre flottante (`--shadow-float`) sur la barre « + trajet ».
- `e2e/schedule.spec.ts` : le nom d'une étape en conflit à heure fixe n'est pas tronqué.
- `docs/specification.md` : timeline du jour.

## Décisions et pourquoi

- **Pastilles sous le nom, pas nom tronqué** : le nom identifie l'étape ; une carte plus haute
  seulement quand c'est nécessaire vaut mieux qu'un nom illisible. La règle « une ligne par
  étape » reste le cas ordinaire.
- **`--row-bg` hérité** plutôt qu'un fond blanc fixe : les lignes compactes d'un dossier teinté
  et de la colonne des idées gardent le fond de leur liste.

## Bugs et pièges rencontrés

- `flex-shrink` très fort ne suffisait pas : le type disparaissait bien d'abord, mais les
  pastilles (`flex: none`) restaient sur la ligne et tronquaient le nom ensuite.

## Tests et vérifications

- TDD : assertion ajoutée au test « une heure fixe en conflit » de `e2e/schedule.spec.ts` et vue
  en échec (nom tronqué) avant la correction.
- Captures avant et après (spec Playwright temporaire, supprimé) : normal, survol d'un trajet,
  focus clavier, compact, tablette.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
