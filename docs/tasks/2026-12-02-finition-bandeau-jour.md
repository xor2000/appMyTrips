# Finition du bandeau du jour

- Date : 2026-12-02
- Type : finition (front)
- Issue : aucune (demande de l'utilisateur, `/impeccable polish` sur le bandeau du jour)

## Demande

Passage de finition complet sur le bandeau du jour : titre et heures, barre du temps, légende,
encart Normal / Compact, bandeau d'alerte. Même branche que la finition de la colonne des idées.

## Constats

Journée de 3 lieux, un trajet, puis un conflit (heure fixe) et un dépassement de la journée ;
captures à 1280 × 900 et 820 × 1100.

- Bandeau d'alerte : texte ambre `--warn` sur `--warn-soft` à 3,1:1 et bouton « Réorganiser »
  blanc sur `--warn` à 3,5:1, sous 4,5:1 pour du texte de 12 px. Le survol éclaircissait le
  bouton (`filter: brightness`), ce qui réduisait encore le contraste.
- Icône d'alerte lue par les lecteurs d'écran (pas d'`aria-hidden`).
- « Réorganiser » sans transition ni état d'appui, contrairement aux autres boutons.

## Ce qui a été fait

- `themes/carnet.css` : jeton `--warn-strong: #925f0d` (ambre à 70 % mêlé à l'encre ; 4,9:1 sur
  `--warn-soft`, 5,4:1 sous du texte blanc).
- `DaySummary.svelte` : texte du bandeau en `--warn-strong`, icône gardée en ambre vif et
  `aria-hidden` ; « Réorganiser » sur fond `--warn-strong`, survol plus foncé, transitions et
  descente de 1 px à l'appui, texte en 700.
- `styles.test.ts` : contrastes de l'ambre (texte et bouton à 4,5:1 au moins) et bandeau écrit en
  `--warn-strong`.
- `apps/web/DESIGN.md` : couleur `alerte-forte`.

## Décisions et pourquoi

- **Nouveau jeton plutôt qu'un `color-mix` local** : la même paire (texte ambre sur fond ambre
  pâle) sert ailleurs ; le jeton pourra la corriger partout.
- **Légende empilée gardée** : sur une colonne de 420 px, la légende passe à la ligne à côté de
  l'encart Normal / Compact ; elle reste lisible comme une liste.

## Hors périmètre, relevé

- Même défaut de contraste dans les pastilles ambre (« Ferme à 18 h », trajet « forcé ») et
  rouges (« Conflit », `--bad` sur `--bad-soft` à 3,9:1) des cartes d'étape et des trajets.

## Tests et vérifications

- TDD : tests de `styles.test.ts` vus en échec sur l'ancien thème et l'ancien bandeau, verts
  après la correction.
- Captures (spec Playwright temporaire, supprimé) : sans alerte, conflit, survol et focus de
  « Réorganiser », dépassement, tablette.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
