# Micro-interactions : un carnet de route plus vivant

- Date : 2026-12-02
- Type : amélioration visuelle (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable delight`)

## Demande

Rendre l'application plus ludique, moderne et vivante : micro-interactions, animations fluides,
effets au survol, sans changer la structure ni les fonctionnalités. Ne pas surcharger : le plus
d'éléments possible sans défilement, colonne de gauche facile à lire.

## Principe

Chaque élément garde sa place et sa taille (densité, glisser-déposer, e2e) : le mouvement est porté
par l'icône, avec un geste qui dit son sens. Quelques moments choisis complètent : la journée se
dessine, un conflit attire l'œil, l'info-bulle se pose.

## Ce qui a été fait

- `tokens.css` : `--ease-out`, `--ease-pop` (léger dépassement, réservé aux icônes), `--dur-fast`
  (150 ms), `--dur-pop` (260 ms).
- Pilule d'outils de la carte (`TripMap.svelte`, attribut `data-tool`) : fond au survol ; la
  boussole d'« Explorer la zone » tourne d'un quart de tour (et le reste tant que le panneau est
  ouvert), la loupe s'incline, l'épingle saute, le pentagone tourne d'un cinquième de tour.
- Info-bulle de la carte : le contenu se pose (opacité, 6 px, 97 %, 200 ms) ; le conteneur,
  positionné par MapLibre, n'est pas animé. Tuiles d'action : l'icône se soulève au survol
  (`MapPopup.svelte`).
- Carte d'étape (`StepCard.svelte`) : filet teinté de la couleur du type au survol, tuile plus
  colorée et pictogramme incliné ; deux ondes partent du liseré rouge quand un conflit apparaît
  sur une carte affichée (classe `pulse`, posée par un `$effect` quand le retard passe de 0 à plus
  de 0, retirée à `animationend` ; une carte déjà en conflit à l'affichage ne pulse pas) ; sablier
  du temps libre qui se retourne.
- Trajets (`LegTile.svelte`) : le véhicule avance de 3 px au survol ; les modes de « + trajet » se
  soulèvent.
- Barre du temps (`DaySummary.svelte`) : se dessine de gauche à droite à l'affichage d'un jour
  (`{#key d.id}` dans la page voyage) ; une modification dans le même jour (étape ajoutée, durée
  changée) fait glisser les parts vers leur nouvelle taille, sans redessiner la barre.
- Idées : l'ampoule s'allume au survol du panneau. Logo : penche au survol. Onglets des jours :
  transitions de couleur, survol teinté, pastille d'alerte qui apparaît d'un saut. Menu « Fond de
  carte » : la coche d'un calque apparaît d'un saut.
- `apps/web/DESIGN.md` : règles de mouvement (geste porté par l'icône, info-bulle).

## Décisions et pourquoi

- **Aucun déplacement d'élément** : une carte qui se soulève sortirait de sous le pointeur, et
  le glisser-déposer comme la densité de la colonne exigent des positions stables.
- **Pas d'entrée animée des cartes** : chaque changement de jour la rejouerait, et un décalage
  pendant un glisser fait tomber le dépôt ailleurs (constaté en e2e).
- **Mouvement réduit** : la règle globale de `global.css` ramène tout à 0,01 ms ; les changements
  d'état restent lisibles par la couleur.

## Tests et vérifications

- Captures (spec Playwright temporaire, supprimé) : survols de carte, trajet, mode, outils,
  idées, logo ; info-bulle ; animation de la barre mesurée en cours (`getAnimations`).
- Captures de mouvement `impeccable motion-capture`, en mouvement normal et réduit, sur une page
  de démonstration temporaire (vrais composants, fausses données, supprimée) : conflit, tracé de
  la barre, parts, survols de carte, trajet, mode, sablier, ampoule, coche d'un calque.
- Revue par l'agent `impeccable-motion-reviewer`, deux tours :
  - premier tour : pulsation du conflit rejouée à chaque montage, halo caché sous le liseré ;
  - corrigé (classe `pulse`, nouvelles images clés) ; au second tour, 3 corrections résolues sur 4.
  - Reste partiel : la capture réduite du choix de mode, que l'outil refuse (« New animation
    started after capture readiness »). Preuve de repli : en mouvement réduit, la transition de
    l'icône vaut `1e-05s` et son état final s'applique d'un coup.
  - Non couverts par la revue (carte requise) : outils de la carte, info-bulle, logo, pastille
    d'alerte des onglets, sorties de survol.
- `StepCard.test.ts` : pulsation à l'apparition d'un conflit seulement, vue en échec sans la
  correction.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
