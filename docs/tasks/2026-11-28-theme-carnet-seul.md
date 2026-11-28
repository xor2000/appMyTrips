# Thème « Carnet clair » seul

- Date : 2026-11-28
- Type : autre (retrait de fonctionnalité)
- Issue : aucune

## Demande

« Ne garder pour le moment que le thème Carnet clair. » Choix de l'utilisateur : tout supprimer (thèmes Pastel ludique clair et sombre, « Automatique », sélecteur), plutôt que les masquer en gardant leur CSS.

## Ce qui a été fait

- Supprimés : `lib/styles/themes/pastel.css`, `lib/theme.ts` (+ test), `components/ThemePicker.svelte` (+ test).
- `themes/carnet.css` : sélecteur `[data-theme='carnet']` remplacé par `:root` ; il porte désormais toutes les variables (les deux fichiers définissaient exactement le même jeu de variables, vérifié avant suppression).
- `global.css` : n'importe plus que `carnet.css` ; `tokens.css` : commentaire mis à jour.
- `app.html` : le script en ligne ne pose plus `data-theme` ; il applique seulement la taille d'affichage.
- `ProfileMenu.svelte` : groupe « Thème », icônes, état et fonction de choix retirés, ainsi que le style des entrées cochées devenu inutilisé (`.item.sub`, `.item[aria-checked='true']`).
- « Mon compte » : sélecteur de thème retiré ; la section « Apparence » devient « Affichage de la journée ».
- `docs/specification.md` et `CLAUDE.md` (convention des styles, illustrations) mis à jour.

## Décisions et pourquoi

- Le dossier `styles/themes/` est gardé avec le seul `carnet.css` : les couleurs restent séparées des tokens, et un thème pourra revenir sans tout redécouper.
- Ancienne clé `mytrips.theme` : d'abord laissée telle quelle (plus lue). Puis, à la demande de l'utilisateur (PR suivante), le script en ligne de `app.html` l'efface à chaque chargement (`localStorage.removeItem`, dans le `try` existant). Testé en unitaire (`styles.test.ts` exécute le script de `app.html` avec un stockage factice : clé effacée, taille d'affichage toujours appliquée) et en e2e (`theme.spec.ts` : clé `pastel-dark` ignorée puis absente après rechargement).
- Les limites connues « un changement de thème ne recolore les tracés / pastilles qu'au dessin suivant » sont retirées de la spécification : il n'y a plus de changement de thème possible.

## Bugs et pièges rencontrés

- svelte-check signale les sélecteurs CSS devenus inutilisés (`.item[aria-checked='true']` du menu du profil, qui ne servait qu'aux thèmes) : à surveiller après tout retrait de balisage.

## Tests et vérifications

- Écrits d'abord et vus en échec (5 échecs) : `lib/styles/styles.test.ts` (nouveau : un seul fichier de thème, sur `:root`, seul importé par `global.css`, plus de `mytrips.theme` ni de `data-theme` dans `app.html`) ; `ProfileMenu.test.ts` (plus de groupe « Thème », 5 entrées au clavier au lieu de 9). `illustrations.test.ts` ne vérifie plus que `carnet.css`.
- E2E : `theme.spec.ts` réécrit (aucun choix de thème sur « Mon compte » ni dans le menu, fond du Carnet sans attribut, ancien thème mémorisé ignoré) ; `header.spec.ts` (plus de groupe « Thème »).
- `pnpm lint`, `pnpm typecheck` (0 erreur, 0 avertissement), `pnpm test` (core 244, api 194, web 452), `pnpm build` : verts.
- `pnpm test:e2e` : 85 réussis, 7 en échec en parallèle. Relancés sur un worker : 6 verts (charge de la machine), mais « beaucoup de jours » (`trips.spec.ts`) échoue à chaque fois (voir ci-dessous). Corrigé, il passe 3 fois sur 3 ; `trips.spec.ts`, `theme.spec.ts` et `header.spec.ts` complets verts.

## E2E « beaucoup de jours »

- **Cause** : avec Carnet, les onglets des jours sont plus larges ; il faut environ 11 pages de défilement pour atteindre J45. La boucle du test vérifiait `next.isEnabled()` puis cliquait : si le défilement doux atteignait la fin entre les deux, la flèche se désactivait et le clic l'attendait jusqu'au délai du test. Ce n'est pas un défaut de l'application : mesuré en fin de liste, `scrollLeft` vaut bien `scrollWidth − clientWidth` et la flèche est désactivée.
- **Correction** : clic à délai court (1 s) dont l'échec est ignoré, au plus 30 essais. Un `expect(...).toPass()` a été essayé puis écarté : ses pauses entre essais (jusqu'à 1 s) ne laissaient pas assez de clics dans le délai.

## Revue

- Auto-revue : sélecteurs CSS devenus inutiles dans le menu du profil retirés (signalés par svelte-check) ; rien d'autre.
- Revue indépendante : 0 bloquant, 0 important, 4 mineurs. Toutes les variables lues par les composants sont bien définies sur `:root` ; plus aucun reste du système de thèmes. Corrigés : une espace avant un point dans la spécification, une ligne trop longue dans `CLAUDE.md`, « 24 thèmes » des illustrations renommé « 24 sujets » (confusion possible avec le thème visuel). Effacer `mytrips.theme` du `localStorage` au chargement : d'abord non retenu (facultatif), puis fait à la demande de l'utilisateur.

## Reste à faire

Rien.
