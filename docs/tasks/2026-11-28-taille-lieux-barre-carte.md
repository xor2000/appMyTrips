# Taille des lieux d'un jour et barre d'outils de la carte

- Date : 2026-11-28
- Type : fonctionnalité
- Issue : aucune

## Demande

1. Dans la liste des lieux, deux boutons juste sous la barre du temps pour changer la taille des
   items : « Normal » (actuel) et une variante qui donne aux étapes et dossiers des jours le style
   et la taille des items et dossiers des idées. Maquette demandée d'abord (artefact Design).
2. Carte : barre d'outils dans l'ordre « Explorer la zone », « Rechercher », « Lieu », « Zone »…,
   « Lieu » renommé « Ajouter un lieu » et « Rechercher » renommé « Rechercher un lieu ».

En cours de route, l'utilisateur a demandé en mode Compact l'heure de début et de fin en gras
avec une icône d'horloge, placée ensuite à droite après l'heure de fin, et de garder dans les
dossiers compacts leurs heures de début et de fin et leur nombre d'étapes.

## Ce qui a été fait

- `apps/web/src/lib/density.ts` : `DENSITIES` (« Normal », « Compact »), `readDensity` /
  `saveDensity` (clé `mytrips.density`, « normal » par défaut, stockage bloqué toléré), sur le
  modèle de `lib/layout.ts`.
- `components/schedule/DensitySwitch.svelte` : groupe « Taille des lieux », deux boutons à icône
  et libellé (`aria-pressed`).
- `DaySummary.svelte` : snippet facultatif `aside`, rendu dans une ligne `day-under-bar` avec la
  légende (légende à gauche, contenu à droite), affichée aussi quand la barre est vide.
- `Timeline.svelte` : prop `dense` transmise à `StepCard` et `GroupCard` ; les zones de dépôt de
  la timeline restent normales.
- `StepCard.svelte` : en variante dense avec horaires, « début → fin » en gras puis horloge
  (`clock`), sans filet ; les idées (sans horaires) ne changent pas.
- `GroupCard` : inchangé ; en variante dense, son en-tête garde déjà début → fin et nombre
  d'étapes (test ajouté pour le verrouiller).
- Page voyage : état `density` (lu au chargement, mémorisé au changement), `DensitySwitch` dans
  l'en-tête de chaque jour, `dense` sur les timelines de la liste et des colonnes du plein écran.
- `TripMap.svelte` : ordre Explorer la zone, Rechercher un lieu, Ajouter un lieu, Zone, hors
  ligne ; libellés renommés ; pilule en `flex-wrap` bornée à la largeur de la carte.
- Textes : état vide de la timeline, commentaires, e2e (`{ name: 'Ajouter un lieu' }`,
  `'Rechercher un lieu'`), `CLAUDE.md`, `docs/specification.md`.

## Décisions et pourquoi

- **Trajets et temps libre gardés en Compact** : choix de l'utilisateur (« Tout garder »), seules
  les cartes rétrécissent.
- **Zones de dépôt de la timeline non compactées** : leur hauteur (8 px) sert au centrage des
  trajets (`--leg-offset`) ; les zones intérieures d'un dossier suivent `dense` comme dans les idées.
- **Choix mémorisé par appareil et commun à tous les jours**, comme l'affichage de la journée.
- **Libellés avec icône** pour les deux boutons (plutôt que des icônes seules) : leur sens n'est
  pas évident sans texte, et la place existe à côté de la légende.
- **Titre du panneau « Rechercher » inchangé** : seule l'étiquette du bouton était demandée.

## Bugs et pièges rencontrés

- Le libellé « Ajouter un lieu » est aussi le nom de la fenêtre `NewPlaceDialog` : sans conflit
  (rôles `button` et `dialog` distincts), mais `getByRole('button', { name, exact: true })` reste
  nécessaire.

## Tests et vérifications

- TDD : tests écrits d'abord et vus en échec (modules absents, variante compacte absente) :
  `density.test.ts`, `DensitySwitch.test.ts`, `DaySummary.test.ts` (contenu sous la barre),
  `StepCard.test.ts` (variante dense : début et fin puis horloge, temps libre ; pas d'horloge en
  normal), `GroupCard.test.ts` (dossier compact : heures et nombre d'étapes), `Timeline.test.ts`
  (dense transmis aux étapes et dossiers, normal par défaut).
- E2E : `e2e/density.spec.ts` (boutons sous la barre, carte plus basse, heure et trajet gardés,
  mémorisé au rechargement, retour à Normal) ; `e2e/zones.spec.ts` vérifie l'ordre de la barre.
- `e2e/new-place.spec.ts` (« plus de boutons d'ajout sous les lieux du jour ») adapté : le nom
  « Ajouter un lieu » est désormais celui de l'outil de la carte, seul autorisé.
- Résultats : `pnpm lint`, `pnpm typecheck`, `pnpm test` (core 274, api 217, web 491) et
  `pnpm build` au vert. E2E complet : instabilités de charge variables d'un passage à l'autre
  (auth, smoke, legs, step-popup), toutes vertes en relance isolée sauf
  `poi.spec.ts` « trop loin : la découverte invite à zoomer » (zoom 14 au lieu de 13), qui échoue
  dès que `poi.spec.ts` complet tourne avec `--workers=1` : **reproduit à l'identique sur la base
  `40269cc` sans ce travail**, et vert lancé seul. Préexistant, non traité.
- Non vérifié à la main dans le navigateur (couvert par les e2e : boutons, compact, mémorisation,
  ordre de la barre).

## Revue

- Auto-revue et revue indépendante. Points corrigés : test e2e de `search.spec.ts` encore sur les
  anciens libellés et l'ancien ordre (bloquant) ; ligne sous la barre sans `flex-wrap` (colonnes
  étroites du plein écran) ; sélecteur poussé à droite même sans légende (`margin-left: auto`) ;
  rayon en dur remplacé par un calcul sur `--radius-sm` ; commentaires et noms de tests sur
  « Lieu » / « Rechercher » ; test « pas d'horloge en normal » ajouté.
- Faux positif écarté : aucun.

## Reste à faire

- `poi.spec.ts` « trop loin » : dépendance à l'ordre des tests en `--workers=1` (préexistant ; le
  cadrage d'un seul point garde le zoom courant s'il dépasse 13).
