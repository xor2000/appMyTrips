# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Le créateur de l'application et ses proches (famille, amis) qui préparent ensemble leurs voyages.
Un voyage appartient à une personne et se partage par lien d'invitation, en lecture seule ou en
modification. L'inscription est libre (captcha, limite par IP), mais le public visé reste ce cercle
restreint : pas d'ambition d'ouverture à un large public à ce stade.

Situation d'usage : devant un ordinateur ou une tablette, avant le départ, pour construire et
ajuster le programme jour par jour ; on y revient souvent, par petites retouches.

## Product Purpose

Organiser un voyage en détail : une période découpée en jours, chaque jour une suite ordonnée
d'étapes (lieux, séjours, randonnées), des trajets entre elles et une carte. L'application calcule
les horaires de la journée, signale les conflits, les dépassements et les lieux fermés, et propose
des réorganisations. Les idées non encore placées vivent à part, rangées en dossiers.

Réussite : un programme réaliste et vérifié, préparé à plusieurs, sans ressaisie entre outils.

## Positioning

- **Horaires calculés** : durées sur place, heures fixes, trajets routés (OSRM, Transitous),
  horaires d'ouverture OpenStreetMap confrontés à la visite prévue. Une journée intenable se voit.
- **Carte et timeline liées** : la journée à gauche, la carte à droite ; chaque lieu existe dans les
  deux et s'y sélectionne de la même façon.
- **Données libres et gratuit** : OpenStreetMap, Photon, Overpass, Wikipédia, Wikidata, Commons,
  Wikivoyage, Open-Meteo. Ni publicité, ni données propriétaires, ni coût d'hébergement (offres
  gratuites de Cloudflare).
- **Préparer, pas réserver** : outil de préparation et d'idées, sans vente de réservations ni
  recommandation sponsorisée.

## Operating Context

- Page voyage : timeline du jour (affichage « Liste et carte ») ou tous les jours en colonnes
  (« Plein écran »), carte MapLibre avec fonds et calques (OSM France, satellite, randonnée, météo…).
- Pas de page d'accueil : « / » ouvre le dernier voyage consulté ; on change de voyage par la liste
  de l'en-tête.
- Ajout de lieux par la carte (bouton « Ajouter un lieu », clic droit), la recherche, « Explorer la
  zone » et ses incontournables, l'import Google My Maps (CSV, KML) ou un fichier GPX.
- Fiche « Informations » d'un lieu : présentation, histoire, photos, infos pratiques, météo, tirées
  des sources libres ; rien n'est inventé quand une source manque.
- Échanges avec Google My Maps (import et export KML) : les utilisateurs viennent de cet outil ou
  y partagent leurs cartes.
- Usage à la souris et au clavier (menus contextuels, Échap, Ctrl+Z), glisser-déposer pour
  réordonner.

## Capabilities and Constraints

- **Desktop et tablette uniquement** (768 px et plus, mise au point à 1280 px). Aucune adaptation
  téléphone : une application mobile distincte viendra plus tard en réutilisant `packages/core`.
- Interface, messages et terminologie en **français** : voyage, jour (J1, J2…), étape, lieu, séjour,
  idée, dossier, trajet, zone, randonnée.
- Thème clair unique, taille d'affichage réglable (80 / 90 / 100 %).
- Plus de PWA ni de mode hors ligne (retirés le 02/12/2026).
- Worker Cloudflare gratuit : 10 ms de CPU par requête ; les calculs lourds se font dans le
  navigateur. Photos dans D1 (une par lieu, 1 Mo), pas de R2.
- Services externes gratuits sans garantie de disponibilité (Overpass, OSRM, Photon, Wikidata) :
  l'interface doit tolérer leurs pannes et lenteurs.
- Pas d'avis en ligne ni de notes de visiteurs : aucune source gratuite et fiable.
- Pas d'envoi d'e-mail (ni vérification, ni mot de passe oublié en libre-service).

## Brand Commitments

- Nom : **MyTrips**.
- Thème existant « Carnet clair » et illustrations SVG dessinées pour le projet (scènes et pictos
  de voyage) : identité actuelle de l'application.
- Ton : sobre, précis et factuel, en français ; les libellés décrivent l'action (« Ajouter un lieu »,
  « Explorer la zone »).

## Evidence on Hand

- Spécification fonctionnelle et technique : `docs/specification.md` ; historique des décisions :
  `docs/tasks/`.
- Illustrations : `apps/web/src/lib/illustrations/`.
- Aucun témoignage, chiffre d'usage, client ni article de presse : ne pas en inventer.

## Product Principles

1. **La journée doit être tenable** : tout ce qui menace le programme (horaires, fermetures,
   trajets) est visible là où l'on travaille.
2. **Carte et liste ne font qu'un** : un même lieu se comporte de la même façon partout (survol,
   clic, clic droit, popup).
3. **Rien d'inventé** : une donnée absente n'apparaît pas ; chaque information externe cite sa
   source.
4. **Gratuit et libre, sans dépendance payante** : les choix techniques et fonctionnels restent
   dans les offres gratuites et les données ouvertes.
5. **Préparer ensemble** : le partage et l'édition à plusieurs restent sûrs (verrou optimiste,
   droits par voyage).

## Accessibility & Inclusion

Pas de norme formelle visée. Bonnes pratiques soignées au mieux : navigation au clavier (menus
contextuels, fenêtres, Échap), noms accessibles, textes réservés aux lecteurs d'écran, mouvement
réduit respecté. Limites connues : réordonner au clavier n'existe pas (glisser-déposer seul), et les
pastilles WebGL de la carte ne s'atteignent pas au clavier (la liste reste le chemin accessible).
