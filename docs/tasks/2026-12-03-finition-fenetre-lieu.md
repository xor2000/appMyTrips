# Finition de la fenêtre d'un lieu

- Date : 2026-12-03
- Type : finition (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable polish` sur la fenêtre d'un lieu)

## Demande

Passage de finition complet sur les fenêtres « Nouveau lieu » et « Modifier l'étape »
(`StepEditor`), onglets « Le lieu » et « Organisation ».

## Constats

Captures à 1280 × 900 et 820 × 1100 : création et modification, deux onglets, erreur de saisie,
alerte des horaires d'ouverture, focus.

- Erreur de saisie : le message apparaissait en bas de la fenêtre et l'onglet était marqué, mais
  le champ en cause n'était ni signalé, ni focalisé, ni relié au message (« Le nom est
  obligatoire. » sous un champ vide d'apparence normale).
- Onglet « Organisation » : encarts « Planning » et « Position » côte à côte de hauteurs
  différentes (`align-items: start`).
- Alerte des horaires d'ouverture : texte en `--fg` sur ambre pâle, contraste correct ; rien à
  reprendre.

## Ce qui a été fait

- `StepEditor.svelte` : `fail(message, onglet, champ)` marque le champ (`aria-invalid`), le relie
  au message (`aria-describedby` vers l'identifiant du bandeau d'erreur) et lui donne le focus
  après l'affichage de son onglet ; la saisie dans ce champ retire la marque. Champs concernés :
  nom, lien de réservation, latitude, longitude, départ d'un séjour. Grille de l'onglet
  « Organisation » en `align-items: stretch`.
- `controls.css` : champ `aria-invalid` encadré de rouge, avec halo `--bad-soft`, au repos comme
  au focus (règle commune aux fenêtres).
- `StepEditor.test.ts` : champ marqué, relié au message et focalisé (nom vide, lien invalide), plus
  marqué une fois corrigé.
- `docs/specification.md` : fenêtre du lieu.

## Décisions et pourquoi

- **Message gardé en bas de la fenêtre** : un seul emplacement pour toutes les erreurs, y compris
  celles du serveur ; le champ, marqué et relié, dit où corriger.
- **Règle `aria-invalid` dans `controls.css`** : toute fenêtre qui marque un champ en profite.

## Tests et vérifications

- TDD : deux tests de `StepEditor.test.ts` vus en échec avant la correction.
- Captures avant et après (spec Playwright temporaire, supprimé).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
