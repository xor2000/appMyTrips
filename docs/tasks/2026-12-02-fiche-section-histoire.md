# Fiche « Informations » : section « Histoire » de l'article Wikipédia

- Date : 2026-12-02
- Type : fonctionnalité
- Issue : aucune (demande directe)

## Demande

Pour « Plaza de España » (Séville), la fiche ne reprenait pas le paragraphe « Histoire » de
l'article « Place d'Espagne (Séville) ». Elle n'affichait que le résumé d'introduction de l'API
REST (`/page/summary`), une seule phrase de 75 caractères pour cet article.

## Ce qui a été fait

- `packages/core/src/wiki/wiki.ts` : `parseHistorySection` lit la réponse
  `prop=extracts&explaintext&exsectionformat=wiki` et en extrait la section « Histoire »,
  « Historique » ou « History » (jusqu'à la section suivante de même niveau, sous-titres retirés,
  paragraphes gardés, coupée en fin de phrase vers 1 500 caractères avec « … ») ;
  `PlaceAbout.history`.
- `apps/api/src/wiki/client.ts` : `history(article)` (un appel, délai de 5 s) ; route
  `/api/wiki/about` : appel en parallèle du résumé, échec toléré.
- Front : `ABOUT_VERSION` passe à 3 (écarte les réponses en cache), `history` par défaut à null ;
  `PlaceInfoDialog` : la section dans l'onglet « Histoire » (paragraphes gardés), l'introduction
  passe alors dans « Présentation » ; sans section, l'introduction reste dans « Histoire » ; la
  longueur de la section compte pour le choix des onglets.
- E2E : texte du Louvre (avec « Histoire ») dans `e2e/mock-services.mjs`.

## Décisions et pourquoi

- **Un seul appel `prop=extracts`** (texte brut de l'article entier) plutôt que `action=parse`
  (liste des sections, puis HTML d'une section) : un appel au lieu de deux, et du texte brut, sans
  HTML à nettoyer côté Worker.
- **Introduction déplacée en « Présentation »** quand la section existe : pas de texte en double,
  et l'introduction n'est pas perdue.

## Tests et vérifications

- Écrits d'abord et vus en échec : `wiki.test.ts` (section, titres, coupure, absence),
  `test/wiki.test.ts` (paramètres de l'appel, réponse, échec toléré), `api.test.ts` (`v=3`,
  valeur par défaut), `PlaceInfoDialog.test.ts` (section en « Histoire », introduction en
  « Présentation », article sans section), `wiki.spec.ts` (Louvre, avec l'ancienne route).
- Suites complètes : `pnpm test` (core 366, API 256, web 575), ESLint, Prettier (fichiers
  touchés), `pnpm typecheck`, `pnpm build`, `pnpm exec playwright test --workers=2` : 114 verts.
- Coût mesuré : 1,8 ms par analyse (`JSON.parse` et extraction) pour le plus gros article testé
  (« Cathédrale Notre-Dame de Paris », 222 Ko de texte brut ; « Château de Versailles » 116 Ko).

## Revue

Revue indépendante (1 bloquant, 2 importants, 6 mineurs), corrigés avec leurs tests :

- Bloquant : fixture de `PlaceAbout.test.ts` sans `history` (typecheck).
- Texte de l'article en échec : la réponse gardait son `max-age` d'un jour (section absente 24 h)
  → `no-store` dans ce cas ; délai ramené de 5 à 3 s.
- Titres composés (« Histoire du château », « History and architecture ») reconnus, « Histoire
  naturelle » exclue ; section de n'importe quel niveau, jusqu'au titre de même niveau ou
  supérieur.
- Coupure : jamais après une abréviation (« av. J.-C. », « St. »), ni avant la moitié ; sinon au
  dernier espace ; fins de phrase « ! », « ? » et guillemets reconnues.
- Section affichée même sans résumé de l'article (lien seulement s'il existe) ; « Wikipédia » dans
  les sources ; choix des onglets sur la plus longue de la section et de l'introduction.
- Point de performance (article entier en texte brut) : mesuré (1,8 ms au pire testé), un seul
  appel gardé plutôt que deux (`action=parse` puis la section).
- Laissé : titres des autres langues (« Geschichte », « Historia ») non reconnus ; l'introduction
  reste affichée à la place.

## Reste à faire

- Vérifier « Plaza de España » en production.
