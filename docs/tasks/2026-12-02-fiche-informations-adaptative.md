# Fiche « Informations » adaptée à son contenu

- Date : 2026-12-02
- Type : fonctionnalité
- Issue : aucune (demande directe)

## Demande

Revoir le design de la fiche « Informations » d'un lieu : avec peu de données, des zones vides
flottaient (encart « Localisation » seul dans « Présentation », un seul fait dans « Infos
pratiques ») ; pendant le chargement, une petite ligne « Chargement… » en haut d'une zone vide ;
dans « Histoire » (Archives générales des Indes), une barre de défilement alors que la colonne de
gauche était presque vide ; des encarts arrondis à filet dans les onglets. Demandé : un squelette
qui occupe déjà la place, pas d'onglet vide, des colonnes mieux remplies, moins d'encarts.
Maquettes (chargement, fiche quasi vide, fiche intermédiaire, fiche riche) proposées avec le skill
impeccable, puis validées par l'utilisateur.

## Ce qui a été fait

- `apps/web/src/lib/components/Modal.svelte` : nouvelles options, sans effet quand elles sont
  absentes : `medium` (720 px), `steady` (fenêtre ancrée en haut, seul le contenu défile, transition
  de largeur), `lead` (élément à gauche du titre), `subtitleContent` (sous-titre mis en forme, lié
  par `aria-describedby`), `headExtra` (sous le titre).
- `apps/web/src/lib/components/places/PlaceInfoDialog.svelte` :
  - en-tête : tuile du type, catégorie en capitales et adresse, actions « Centrer sur la carte »,
    « OpenStreetMap » (coordonnées en info-bulle) et « Site officiel » ; plus d'encart
    « Localisation » ni de ligne catégorie en double ;
  - rubriques calculées (`sections`, avec leur colonne `side` / `main`) ; « Présentation » n'existe
    que si elle a un contenu ; l'onglet actif retombe sur le premier onglet rempli ;
  - mise en page : onglets si au moins trois rubriques dont une longue (résumé de plus de
    280 caractères, plusieurs photos ou horaires de la semaine) ; sinon page sans onglets sur deux
    colonnes, ou une seule colonne et fenêtre de 720 px ;
  - rubriques rendues par des snippets communs aux deux modes ; sections séparées par des filets ;
    « Histoire » en onglet : repères et « À voir autour » à gauche, résumé à droite ; colonnes
    empilées sous 620 px de large (container queries) ;
  - squelette de chargement (`data-testid="info-skeleton"`), affiché après 150 ms par une animation
    CSS retardée, reflet coupé en mouvement réduit ; message de chargement réservé aux lecteurs
    d'écran ;
  - erreur : bandeau avec « Réessayer » (`loadOnline`, une réponse dépassée par une relance est
    ignorée) ; aucune rubrique : « Aucune autre information sur ce lieu. » ;
  - météo hors onglet : jour prévu seul, ou 4 jours sur une ligne s'il est hors prévisions ;
  - sources dans le pied, à gauche de « Fermer ».
- `docs/specification.md` (description de la fiche, décision du 02/12), `CLAUDE.md` (piège e2e :
  fiche sans onglets pour un lieu peu renseigné).

## Décisions et pourquoi

- **Onglets seulement pour un contenu long** : en dessous, une page en sections se lit d'un coup
  d'œil et ne laisse pas de panneau à moitié vide.
- **Panneaux non empilés** (écart avec la maquette, qui prévoyait la hauteur du panneau le plus
  haut pour tous) : un onglet court aurait gardé un grand vide face à une galerie de photos. À la
  place, la fenêtre est ancrée en haut : en changeant d'onglet, seul son bas bouge.
- **Squelette sur toute la zone de contenu** pendant le chargement (la maquette n'en mettait que
  sur l'inconnu) : la mise en page (onglets ou non, colonnes) dépend des données en ligne ;
  afficher d'abord les données du voyage puis tout réorganiser aurait été plus perturbant.
- **Bandeau du squelette seulement avec une entité Wikidata** : image probable ; sinon pas de
  place réservée pour rien.
- **Coordonnées retirées de l'affichage** : en info-bulle du bouton « OpenStreetMap ».

## Bugs et pièges rencontrés

- Une règle `.btn { color }` dans le composant s'appliquait aussi au bouton « Fermer » du pied
  (snippet `actions`, rendu avec les classes du composant) : limitée à `.head-actions .btn`.
- Les heredocs Bash contenant une apostrophe typographique sont toujours coupés : scripts écrits
  dans des fichiers (déjà noté le 01/12).

## Tests et vérifications

- Unitaires (`PlaceInfoDialog.test.ts`, écrits avant le code et vus en échec : 11 en échec pour la
  bonne raison, puis verts ; 20 tests après la revue) : en-tête et actions, sources dans le pied, Présentation vide sans
  onglet et premier onglet actif, page sans onglets à une colonne (`medium`) et à deux colonnes
  (`data-col`), squelette et message de chargement, « Histoire » en colonnes, aucune rubrique,
  erreur puis « Réessayer », hors ligne sans onglets, météo réduite à 4 jours hors onglet.
- E2E : `new-place.spec.ts` (fiche de l'hébergement sans onglets, dates du séjour visibles), vu en
  échec avant l'implémentation (4 onglets).
- Contrôle visuel par captures (e2e temporaires, retirées) : fiche riche (Louvre, onglet
  « Histoire »), fiche à deux colonnes (hébergement), squelette (réponse retardée) puis fiche
  compacte (Tour Eiffel).
- Suites complètes : `pnpm typecheck` et `pnpm build` verts ; `pnpm test` vert (core 363,
  API 244, web 599, puis web 600 après la revue) ; `pnpm exec playwright test --workers=2` :
  113 verts avant les corrections de revue, puis `wiki`, `new-place`, `photo` et `step-popup`
  relancés après : 21 verts. `pnpm lint` : ESLint vert ; Prettier n'échoue que sur
  `.impeccable/hook.cache.json`, cache local du hook du skill impeccable (exclu de git par
  `.git/info/exclude`, pas par Prettier), hors du dépôt.

## Revue

- Auto-revue : couleur du bouton « Fermer » (règle `.btn` trop large) ; météo hors onglet sans
  jour prévu trop haute dans la colonne étroite (limitée à 4 jours, test ajouté).
- Revue indépendante (0 bloquant, 2 importants, 6 mineurs), corrigés :
  - `about` passait à `'loading'` seulement dans l'effet : le focus initial de `Modal` pouvait
    aller sur un bouton aussitôt remplacé par le squelette → état initial synchrone (test) ;
  - container query des infos pratiques mesurée sur toute la fiche : horaires et faits côte à
    côte dans la colonne étroite → `container-type` sur chaque `.flow` ;
  - « Réessayer » retiré avec le bandeau : focus perdu → focus sur le contenu de la fiche (test) ;
  - région `status` permanente dont seul le texte change (test) ;
  - séparateur lu entre catégorie et adresse (« · » réservé aux lecteurs d'écran) ;
  - prop `subtitle` inutile retirée ;
  - fausse barre d'onglets du squelette affichée seulement quand des onglets sont probables
    (entité Wikidata).
- Écarté : attendre aussi la météo avant de quitter le squelette (une réponse Open-Meteo tardive
  peut ajouter la colonne Météo après coup) ; une prévision qui ne répond pas laisserait le
  squelette indéfiniment, et le chargeur est mémorisé une heure (cas rare).

## Reste à faire

- Contrôle manuel contre les vrais services (Wikipédia, Wikidata, Commons, Overpass).
