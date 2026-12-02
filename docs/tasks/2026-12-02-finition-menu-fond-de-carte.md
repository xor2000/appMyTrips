# Finition du menu « Fond de carte »

- Date : 2026-12-02
- Type : finition (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable polish` sur le menu des fonds)

## Demande

Passage de finition complet sur le menu « Fond de carte » (`BasemapPicker`) : états, focus,
alignements, cohérence avec `apps/web/DESIGN.md`.

## Constats (captures à 1280 × 900, 820 × 1100 et 1280 × 620)

- À 1280 × 900, la liste (7 fonds, 7 calques, 3 titres) dépassait sa hauteur maximale
  (`min(70vh, 560px)`) : elle défilait d'emblée et « Radar de pluie » était coupé, alors que la
  carte avait la place.
- Focus clavier invisible sur la ligne cochée : la règle du fond coché écrasait celle du focus.
- Choix unique (fonds) et choix multiple (calques) montraient la même coche : rien n'indiquait
  qu'on peut cocher plusieurs calques et que le menu reste ouvert.
- Les fonds n'avaient pas de titre, les calques si ; les titres étaient masqués aux lecteurs
  d'écran (`aria-hidden`), qui n'entendaient pas les thèmes.
- Bouton sans transition ni état d'appui, contrairement aux autres boutons (`.btn`).

## Ce qui a été fait

- `BasemapPicker.svelte` :
  - sections en `role="group"` nommées par leur titre visible (`aria-labelledby`, identifiants
    `$props.id()`) : « Fond », « Activités », « Feux de forêt », « Météo » ;
  - fond choisi : teinte sarcelle et coche (survol un peu plus soutenu) ; calque : case de 16 px,
    vide (filet) ou pleine sarcelle avec coche blanche, sans teinte de ligne ;
  - focus clavier : contour sarcelle de 2 px à l'intérieur de la ligne, sur toute ligne ;
  - lignes plus serrées (6 px au lieu de 8 px), titres avec plus d'air au-dessus qu'en dessous ;
  - hauteur bornée par `--basemap-menu-max` (repli `min(70vh, 560px)`), défilement contenu
    (`overscroll-behavior`), barre de défilement fine aux couleurs du thème ;
  - bouton : transitions de 0,15 s et descente de 1 px à l'appui, comme `.btn`.
- `TripMap.svelte` : `.map-wrap` devient un conteneur de taille (`container-type: size`) et
  `.basemap` fixe `--basemap-menu-max: calc(100cqh - 84px - 36px - 8px - 10px)` (carte moins le
  décalage du bouton, le bouton, l'écart et une marge haute).
- `.prettierignore` : `**/.impeccable/hook.cache.json`, cache local du hook Impeccable (exclu de
  git), qui faisait échouer `pnpm lint`.
- `docs/specification.md` : description du menu.

## Décisions et pourquoi

- **Case visible pour les calques** : un choix multiple doit se reconnaître avant de cliquer ; la
  teinte reste réservée au fond, choix unique (règle « de l'onglet » de DESIGN.md).
- **Hauteur selon la carte, pas la fenêtre** : le menu vit dans la carte, dont la hauteur dépend
  de l'en-tête et de l'affichage ; les unités `cqh` la lisent sans JavaScript ni mesure (et sans
  souci avec le `zoom` CSS de la taille d'affichage).
- **Coins de 4 px pour la case** : valeur locale, aucun jeton de rayon ne convient à un carré de
  16 px (`--radius-sm` vaut 8 px).

## Bugs et pièges rencontrés

- La bande grise vue au-dessus du menu sur les premières captures était une zone de la carte pas
  encore dessinée (sonde `elementFromPoint` : le canevas MapLibre), pas un défaut du menu.
- Hors périmètre, relevé : sur tablette, l'attribution dépliée de la carte passe sous le bouton
  « Fond de carte » et le zoom.

## Tests et vérifications

- TDD : test « sections nommées » ajouté à `BasemapPicker.test.ts` et vu en échec (aucun groupe
  « Fond ») avant la correction.
- Captures avant et après aux trois tailles (spec Playwright temporaire, supprimé) : liste
  entière à 1280 × 900 et 820 × 1100, défilement seulement à 1280 × 620.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
