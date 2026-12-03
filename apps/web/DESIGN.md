---
name: MyTrips
description: Carnet de route pour préparer un voyage jour par jour, carte et programme côte à côte.
colors:
  sarcelle: '#0b8f94'
  sarcelle-profonde: '#0a5f66'
  sarcelle-voile: '#e3f2f2'
  brume: '#f4f6f6'
  papier: '#ffffff'
  papier-ombre: '#eef1f1'
  encre: '#17262a'
  ardoise: '#5e6f73'
  filet: '#dfe5e6'
  ok: '#1c9a5b'
  ok-voile: '#e2f6ec'
  alerte: '#c77700'
  alerte-voile: '#fff3d6'
  alerte-forte: '#925f0d'
  danger: '#d23c5a'
  danger-voile: '#fde7ec'
  type-hebergement: '#7b61d1'
  type-restauration: '#e07a2f'
  type-lieu: '#16a0a7'
  type-musee: '#c4458a'
  type-aerien: '#3b6fd8'
  type-randonnee: '#2f9a55'
  type-transport: '#8a9a9c'
  trajet-1: '#0f766e'
  trajet-2: '#2563eb'
  trajet-3: '#7c3aed'
  trajet-4: '#db2777'
  trajet-5: '#ea580c'
  trajet-6: '#16a34a'
  trajet-7: '#0891b2'
  trajet-8: '#64748b'
typography:
  headline:
    fontFamily: 'Manrope Variable, Segoe UI, system-ui, sans-serif'
    fontSize: '18px'
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: '-0.01em'
  title:
    fontFamily: 'Manrope Variable, Segoe UI, system-ui, sans-serif'
    fontSize: '13.5px'
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: 'Manrope Variable, Segoe UI, system-ui, sans-serif'
    fontSize: '14px'
    fontWeight: 500
    lineHeight: 1.5
  label:
    fontFamily: 'Manrope Variable, Segoe UI, system-ui, sans-serif'
    fontSize: '12px'
    fontWeight: 700
    lineHeight: 1.3
  overline:
    fontFamily: 'Manrope Variable, Segoe UI, system-ui, sans-serif'
    fontSize: '10.5px'
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: '0.06em'
  mono:
    fontFamily: 'JetBrains Mono Variable, ui-monospace, Cascadia Mono, Consolas, monospace'
    fontSize: '12px'
    fontWeight: 700
    lineHeight: 1.3
rounded:
  sm: '8px'
  ctrl: '10px'
  md: '12px'
  lg: '18px'
  xl: '22px'
  pill: '999px'
spacing:
  '1': '4px'
  '2': '8px'
  '3': '12px'
  '4': '16px'
  '6': '24px'
  '8': '32px'
components:
  button-primary:
    backgroundColor: '{colors.sarcelle}'
    textColor: '{colors.papier}'
    typography: '{typography.label}'
    rounded: '{rounded.ctrl}'
    padding: '0 14px'
    height: '36px'
  button-primary-hover:
    backgroundColor: '{colors.sarcelle-profonde}'
  button-soft:
    backgroundColor: '{colors.papier-ombre}'
    textColor: '{colors.encre}'
    rounded: '{rounded.ctrl}'
    padding: '0 14px'
    height: '36px'
  button-soft-hover:
    backgroundColor: '{colors.filet}'
  button-ghost:
    backgroundColor: '{colors.papier}'
    textColor: '{colors.encre}'
    rounded: '{rounded.ctrl}'
    padding: '0 14px'
    height: '36px'
  button-ghost-hover:
    backgroundColor: '{colors.papier-ombre}'
  button-danger:
    backgroundColor: '{colors.danger}'
    textColor: '{colors.papier}'
    rounded: '{rounded.ctrl}'
    padding: '0 14px'
    height: '36px'
  icon-button:
    backgroundColor: 'transparent'
    textColor: '{colors.ardoise}'
    rounded: '{rounded.ctrl}'
    size: '36px'
  input:
    backgroundColor: '{colors.papier}'
    textColor: '{colors.encre}'
    typography: '{typography.body}'
    rounded: '{rounded.md}'
    padding: '0 12px'
    height: '40px'
  chip:
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    padding: '2px 8px'
  step-card:
    backgroundColor: '{colors.papier}'
    textColor: '{colors.encre}'
    typography: '{typography.title}'
    rounded: '{rounded.md}'
    padding: '5px 12px 5px 6px'
  leg-tile:
    backgroundColor: '{colors.brume}'
    textColor: '{colors.encre}'
    rounded: '{rounded.pill}'
    padding: '0 10px 0 4px'
    height: '22px'
  modal:
    backgroundColor: '{colors.papier}'
    rounded: '{rounded.lg}'
    padding: '20px'
    width: '480px'
  app-header:
    backgroundColor: '{colors.papier}'
    height: '56px'
    padding: '0 14px'
---

# Design System: MyTrips

## Overview

**Creative North Star: "Le carnet de route"**

MyTrips se présente comme un carnet de voyage tenu au propre : des pages claires (fond brume
`brume`, cartes blanches à filet fin), une écriture nette en Manrope, et la couleur employée comme
des onglets de repérage. Chaque type de lieu, chaque trajet, chaque état (fermé, conflit, temps
libre) a sa teinte ; tout le reste est neutre. La carte occupe la moitié de l'écran et porte
l'essentiel de la couleur ; l'interface autour d'elle reste en retrait.

L'outil est **dense et efficace** : texte de base à 14 px, lignes d'étape d'une seule ligne,
pastilles et horaires en chasse fixe, fenêtres compactes. On travaille longtemps sur un même
voyage, à la souris et au clavier, à 1280 px de large ou sur tablette ; l'écran doit montrer une
journée entière sans défilement superflu. Aucun élément ne se déplace au survol : un état se lit par
un liseré ou une teinte. La vie vient des icônes, qui portent un petit geste propre à leur sens
(la boussole tourne, l'épingle saute, le véhicule avance, le sablier se retourne, l'ampoule
s'allume), et de quelques moments choisis : la barre du temps se dessine, un conflit pulse à son
apparition, l'info-bulle se pose sur son lieu.

Anti-référence confirmée : les **couleurs vives en décor** (l'ancien thème « Pastel ludique »,
retiré). La couleur informe ; elle ne décore pas.

**Key Characteristics:**

- Fond brume, surfaces blanches, filets gris-vert de 1 à 1,5 px.
- Un seul accent d'interface, la sarcelle ; les autres teintes codent un type, un trajet ou un
  état.
- Icônes Lucide sur tuile teintée à 14 % de la couleur du type.
- Densité de bureau : 14 px de base, libellés en 12 px gras, horaires en JetBrains Mono.
- Thème clair unique, illustrations SVG en aplats doux.

## Colors

Palette neutre gris-vert, une sarcelle d'interface, et des teintes de repérage réservées au sens.

### Primary

- **Sarcelle** (`sarcelle`) : bouton principal, focus clavier (contour de 3 px), onglet et option
  choisis, lien d'action. Survol et texte sur fond teinté : **Sarcelle profonde**
  (`sarcelle-profonde`). Fond d'un état choisi ou d'un halo de champ actif : **Voile sarcelle**
  (`sarcelle-voile`).

### Secondary

- **Couleurs de type** (`type-hebergement`, `type-restauration`, `type-lieu`, `type-musee`,
  `type-aerien`, `type-randonnee`, `type-transport`) : icône d'un lieu et sa tuile teintée,
  catégorie en capitales dans les popups, marqueurs de la carte. Toujours portées par la variable
  `--c` du composant.

### Tertiary

- **Palette des trajets** (`trajet-1` à `trajet-8`) : tracés sur la carte, icône du mode dans la
  timeline, couleur choisie d'un dossier ou d'une zone (pastilles `.swatches`).

### Neutral

- **Brume** (`brume`) : fond de page et fond des tuiles de trajet.
- **Papier** (`papier`) : cartes, en-tête, fenêtres, popups, champs.
- **Papier ombré** (`papier-ombre`) : bouton doux, survol d'un bouton fantôme ou icône, fond des
  sélecteurs segmentés.
- **Encre** (`encre`) : texte principal.
- **Ardoise** (`ardoise`) : texte secondaire, libellés de champ, icônes au repos.
- **Filet** (`filet`) : bordures de cartes, de champs, séparateurs.
- **États** : `ok` / `ok-voile` (temps libre, ouvert), `alerte` / `alerte-voile` (horaire dépassé,
  trajet forcé), `danger` / `danger-voile` (conflit, fermé, suppression, erreur de saisie).
  **Ambre fort** (`alerte-forte`, `--warn-strong`) : texte sur `alerte-voile` et fond des boutons
  à texte blanc (bandeau d'alerte du jour) ; l'ambre vif seul n'atteint pas 4,5:1 en petit corps.

### Named Rules

**La règle de l'onglet.** Une couleur saturée n'apparaît que pour repérer quelque chose : un type,
un trajet, un état ou l'action principale. Jamais en fond décoratif, jamais en dégradé.

**La règle de la variable unique.** Aucune couleur en dur dans un composant : tout passe par
`carnet.css` (`--accent`, `--type-*`, `--leg-*`…). Une teinte dérivée se calcule par
`color-mix()` à partir d'une variable.

## Typography

**Display Font:** Manrope Variable (avec Segoe UI, system-ui)
**Body Font:** Manrope Variable (avec Segoe UI, system-ui)
**Label/Mono Font:** JetBrains Mono Variable (avec ui-monospace, Cascadia Mono, Consolas)

**Character:** une seule famille géométrique, lisible en petit corps, dont la graisse fait toute
la hiérarchie (500 à 800) ; la chasse fixe aligne horaires, durées et distances.

### Hierarchy

- **Headline** (800, 18 px, 1,15, −0,01 em) : titre de fenêtre. Le nom de l'appli dans l'en-tête
  monte à 16 px / 800.
- **Title** (700, 13,5 px) : nom d'une étape, d'un lieu dans une liste.
- **Body** (500, 14 px, 1,5) : texte courant, champs (15 px dans les champs standard).
- **Label** (700, 12 à 13 px) : boutons (13 px), libellés de champ (12 px), segments et catégories
  (10,5 à 11,5 px).
- **Overline** (800, 10,5 à 11 px, 0,05 à 0,08 em, capitales) : catégorie d'un lieu dans sa popup,
  titres de rubrique de la fiche « Informations », titres du menu des fonds de carte.
- **Mono** (700, 12 px) : heures de début et de fin, distance et durée des trajets.

### Named Rules

**La règle de la graisse.** La hiérarchie passe par la graisse, pas par la taille : on ne dépasse
pas 18 px dans l'interface de travail.

**La règle des chiffres alignés.** Toute heure, durée ou distance s'écrit en JetBrains Mono.

## Layout

Page voyage en deux volets : la journée à gauche, la carte à droite, séparées par un volet
redimensionnable (`SplitPane`). En « Plein écran », bascule Carte / Timeline, tous les jours en
colonnes. En-tête de 56 px sur toute la largeur.

Cible desktop et tablette : mise au point à 1280 × 900, 768 px minimum. À 1024 px et moins,
l'en-tête passe sur deux lignes. Les règles à 640 px n'évitent que le débordement : aucune
adaptation téléphone. La taille d'affichage (80 / 90 / 100 %) s'applique par `zoom` CSS sur
`<html>`.

Rythme d'espacement sur une base 4 (4, 8, 12, 16, 24, 32 px). Les composants serrés utilisent des
valeurs intermédiaires (6, 10, 14 px) pour tenir la densité.

**La règle de l'immobilité.** Aucun élément ne change de taille ni de place pendant une
interaction : zones de dépôt à hauteur fixe, fenêtres « steady » ancrées en haut, mise en
évidence par liseré.

## Elevation & Depth

Système surtout plat : la profondeur vient du contraste brume / papier et des filets. Les ombres
sont rares, froides (teinte de l'encre) et réservées à ce qui flotte au-dessus de la carte ou de
la page.

### Shadow Vocabulary

- **Carte** (`box-shadow: 0 1px 2px rgb(23 38 42 / 6%)`) : petites pastilles posées sur une
  surface (numéro d'étape).
- **Flottant** (`box-shadow: 0 4px 14px -6px rgb(23 38 42 / 25%)`) : segment choisi, pilule
  d'outils et boutons de la carte, menus.
- **Fenêtre** (`box-shadow: 0 18px 40px -24px rgb(23 38 42 / 30%)`) : panneaux détachés.
- **Modale** (`box-shadow: 0 18px 50px rgb(23 38 42 / 18%)`) : fenêtres, sur un voile
  `rgb(23 38 42 / 40%)` flouté de 3 px.
- **Marqueur** (`box-shadow: 0 3px 8px -2px rgb(0 0 0 / 35%)`) : marqueurs de la carte.

### Named Rules

**La règle du liseré.** Une carte au repos n'a pas d'ombre. La sélection, le survol d'un marqueur
ou un conflit se marquent par un anneau de 2 px (`box-shadow: 0 0 0 2px`) de la couleur du type
ou de `danger`.

## Shapes

Coins doucement arrondis et réguliers : 8 px pour les petites pièces, 10 px pour les contrôles
(boutons, champs des fenêtres, tuiles d'icône, onglets), 12 px pour les cartes d'étape et les
champs standard, 14 px pour les dossiers, 18 px pour les fenêtres. Pilules (999 px) pour les
pastilles, les tuiles de trajet et le temps libre ; cercles pour les pastilles de couleur. Filets
fins de 1 px (champs des fenêtres, boutons fantômes) ou 1,5 px (cartes, champs standard).
Pointillé réservé au provisoire : idée sur la carte, temps libre, ligne de la timeline.

## Components

### Buttons

Compacts et nets : Manrope 700 en 13 px, rien d'autre ne les distingue que leur fond.

- **Shape:** coins de 10 px, hauteur 36 px, marge horizontale 14 px, icône à 7 px du libellé.
- **Primary:** fond sarcelle, texte blanc ; survol sarcelle profonde.
- **Hover / Focus:** transition de couleur de 0,15 s ; appui : descente de 1 px ; focus clavier :
  contour sarcelle de 3 px décalé de 2 px.
- **Secondary / Ghost / Tertiary:** doux (fond papier ombré), fantôme (papier à filet), danger
  (fond rouge) et danger fantôme (texte rouge, filet rosé). Bouton icône carré de 36 px, icône
  ardoise, fond papier ombré au survol, appui à 95 %.

### Chips

- **Style:** pilule, 12 px en 600, fond voile de l'état et texte de sa couleur (« Fermé ce jour »
  en danger, « Ferme à 18 h » en alerte, « estimé » en sarcelle, « forcé » en alerte).
- **State:** informatives, non cliquables, sauf l'action proposée qu'elles portent (« Déplacer au
  jour N »).

### Cards / Containers

- **Corner Style:** 12 px (cartes d'étape), 14 px (dossiers), 18 px (fenêtres).
- **Background:** papier sur fond brume.
- **Shadow Strategy:** aucune au repos (voir La règle du liseré).
- **Border:** filet de 1,5 px ; dossier teinté par sa couleur (`--gc`).
- **Internal Padding:** serré, 5 px vertical, 6 à 12 px horizontal.

### Inputs / Fields

- **Style:** fond papier, filet de 1,5 px, coins de 12 px, hauteur 40 px ; dans les fenêtres,
  variante à filet de 1 px, coins de 10 px et marge 9 × 11 px. Libellé en 12 px gras ardoise
  au-dessus.
- **Focus:** bordure sarcelle et halo voile sarcelle de 3 px.
- **Error / Disabled:** message dans un bandeau voile danger, texte danger en 13 px 600 ; onglet du
  champ en cause marqué d'une pastille rouge. Désactivé : opacité 0,55.

### Navigation

- **En-tête :** papier, 56 px, filet bas ; logo en coins de 10 px et nom « MyTrips » en 16 px / 800,
  puis le sélecteur de voyage (combobox) et les jours.
- **Onglets :** à liseré, coins de 10 px (fenêtre du lieu, fiche « Informations »).
- **Choix exclusifs :** segments sur fond papier ombré, segment choisi en papier avec ombre
  flottante et texte sarcelle profonde ; grille de catégories à filet, catégorie choisie bordée
  et teintée à 8 % de sa couleur.

### Carte d'étape (signature)

Une ligne par lieu : tuile d'icône de 28 px (coins 10 px, fond à 14 % de la couleur du type,
pictogramme de la couleur du type), numéro en pastille blanche dans son coin, nom en Title,
pastilles d'état, horaires en mono séparés par un filet. Variante dense (idées) : sans cadre,
icône nue de 20 px, nom en 13 px / 500, fond encre à 7 % au survol.

### Tuile de trajet (signature)

Pilule de 22 px centrée sur la ligne de la timeline, fond brume plein (le pointillé ne la
traverse pas), icône du mode de 16 px dans sa couleur, valeurs en mono 11,5 px, source « estimé »
ou « forcé » en pastille. Survol ou sélection : anneau de 2 px de la couleur du trajet.

### Info-bulle de lieu (signature)

En-tête commun à tous les lieux : tuile d'icône teintée à gauche, catégorie en Overline de la
couleur du type et nom en colonne, croix à part. Trois actions en tuiles de 48 px (icône au-dessus
du libellé) toujours à la même place.

## Do's and Don'ts

### Do:

- **Do** passer chaque couleur par une variable de `carnet.css`, et dériver les teintes par
  `color-mix()` (tuile d'icône à 14 %, catégorie choisie à 8 %).
- **Do** marquer la sélection, le survol d'un marqueur et les conflits par un anneau de 2 px, sans
  déplacement ni changement de taille.
- **Do** écrire heures, durées et distances en JetBrains Mono.
- **Do** garder la densité : 14 px de base, contrôles de 36 px, une ligne par étape.
- **Do** respecter `prefers-reduced-motion` : animations et transitions ramenées à 0,01 ms.
- **Do** confier le geste du survol à l'icône (`--dur-pop`, `--ease-pop`, 260 ms à léger
  dépassement), jamais à la carte ou au bouton qui la porte.
- **Do** animer le contenu d'une info-bulle MapLibre, jamais son conteneur (positionné par un
  `transform` en ligne).
- **Do** dessiner les illustrations uniquement avec les variables `--illu-*`.

### Don't:

- **Don't** employer de couleurs vives en décor, de fonds saturés ni de dégradés (anti-référence :
  l'ancien thème « Pastel ludique »).
- **Don't** écrire une couleur en dur dans un composant.
- **Don't** faire bouger un élément au survol (pas de translation ni d'agrandissement des cartes).
- **Don't** appliquer `transition`, `transform` ou `scale` à l'élément d'un marqueur MapLibre : la
  mise en évidence va sur son élément intérieur.
- **Don't** ajouter de thème sombre ni de choix de thème : thème clair unique.
- **Don't** dépasser 18 px pour un titre dans l'interface de travail.
