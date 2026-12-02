# Finition de l'en-tête de l'application

- Date : 2026-12-02
- Type : finition (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable polish` sur l'en-tête)

## Demande

Passage de finition complet sur l'en-tête : logo, sélecteur de voyage, onglets des jours,
affichage, annuler / rétablir, partage, menu du profil. Même branche que les finitions de la
colonne des idées et du bandeau du jour.

## Constats

Voyage de 15 jours (les onglets débordent) ; captures à 1280, 1100 et 820 px de large.

- Focus clavier d'un onglet de jour rogné : le contour extérieur sortait de la zone qui défile et
  n'apparaissait que d'un côté.
- `role="tablist"` sans le clavier attendu : les 16 onglets étaient 16 arrêts de tabulation, et la
  flèche droite faisait défiler la liste au lieu de passer au jour suivant ; le jour choisi
  sortait alors à moitié de la partie visible.
- Un jour sélectionné hors de la partie visible (au chargement sur J12, ou choisi ailleurs)
  n'était pas ramené à l'écran.
- Sélecteur de voyage, menu du profil, boutons d'affichage, annuler, rétablir et partager : rien à
  reprendre.

## Ce qui a été fait

- `DayTabs.svelte` :
  - motif ARIA des onglets, activation manuelle : seul l'onglet sélectionné est dans l'ordre de
    tabulation (`tabindex` 0, les autres -1) ; flèches gauche et droite (en boucle), Début et Fin
    déplacent le focus et amènent l'onglet à l'écran ; Entrée ou Espace choisit le jour ;
  - focus dessiné à l'intérieur de l'onglet (contour de 2 px décalé de -2 px et liseré clair),
    visible aussi sur l'onglet sélectionné sarcelle ;
  - le jour sélectionné est amené dans la partie visible (`scrollIntoView`, `nearest`).
- `DayTabs.test.ts` : un seul arrêt de tabulation, flèches / Début / Fin sans changer de jour,
  jour sélectionné ramené à l'écran.
- `docs/specification.md` : en-tête.

## Décisions et pourquoi

- **Activation manuelle** : changer de jour recharge la timeline et recadre la carte ; parcourir
  15 jours aux flèches ne doit pas déclencher 15 changements.
- **Focus intérieur** plutôt qu'une marge autour de la zone qui défile : une marge aurait décalé
  les onglets ou chevauché les flèches de défilement.

## Tests et vérifications

- TDD : trois tests de `DayTabs.test.ts` vus en échec avant la correction.
- Captures avant et après (spec Playwright temporaire, supprimé) : repos, survol, focus, flèche
  droite, sélecteur ouvert, menu du profil, 1100 et 820 px.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
