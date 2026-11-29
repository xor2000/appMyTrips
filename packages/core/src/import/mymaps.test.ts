import { describe, expect, it } from 'vitest';
import {
  IdeasImport,
  MYMAPS_IMPORT_MAX,
  MyMapsImportError,
  parseMyMapsCsv,
  parseMyMapsFile,
  parseMyMapsKml,
} from './mymaps';

/** Extrait d'un export CSV réel de Google My Maps (un calque). */
const CSV = [
  'WKT,nom,description',
  '"POINT (4.34236764908 50.8464078054)",Astérix et Obélix - Goscinny & Uderzo,',
  '"POINT (4.347324371337891 50.838305155972755)",Blondin et Cirage - Jijé,{{http://www.bruxelles.be/dwnld/67170955/BLONDIN.JPG|200}',
  '"POINT (4.3455862999 50.8376411641)",Boule et Bill - Roba,{{http://www.bruxelles.be/dwnld/42134758/BOULE.JPG|200}}',
  '"POINT (4.348182678222656 50.844443245395574)",Monsieur Jean - Dupuy & Berberian,{{http://www.bruxelles.be/dwnld/50055124/Monsieur%20Jean.jpg}}',
].join('\n');

const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Bruxelles</name>
    <Folder>
      <name>Parcours BD</name>
      <Placemark>
        <name>Gaston Lagaffe</name>
        <description><![CDATA[Fresque de <b>Franquin</b><br>rue de l'Écuyer]]></description>
        <styleUrl>#icon-1899-0288D1</styleUrl>
        <ExtendedData>
          <Data name="Auteur"><value>Franquin</value></Data>
        </ExtendedData>
        <Point>
          <coordinates>
            4.3537402153,50.8492461098,0
          </coordinates>
        </Point>
      </Placemark>
      <Placemark>
        <name>Itinéraire</name>
        <LineString><coordinates>4.3,50.8,0 4.4,50.9,0</coordinates></LineString>
      </Placemark>
    </Folder>
    <Folder>
      <name>Musées</name>
      <Placemark>
        <name>Centre belge de la BD</name>
        <Point><coordinates>4.3594,50.8510</coordinates></Point>
      </Placemark>
    </Folder>
  </Document>
</kml>`;

describe('parseMyMapsCsv', () => {
  it('lit un export My Maps : nom, coordonnées (WKT « POINT (lng lat) ») et ordre gardé', () => {
    const { places, skipped } = parseMyMapsCsv(CSV);
    expect(skipped).toBe(0);
    expect(places).toHaveLength(4);
    expect(places[0]).toEqual({
      name: 'Astérix et Obélix - Goscinny & Uderzo',
      lat: 50.8464078054,
      lng: 4.34236764908,
      notes: '',
    });
    expect(places.map((p) => p.name)).toEqual([
      'Astérix et Obélix - Goscinny & Uderzo',
      'Blondin et Cirage - Jijé',
      'Boule et Bill - Roba',
      'Monsieur Jean - Dupuy & Berberian',
    ]);
  });

  it('description : les images « {{lien|taille}} » deviennent leur lien (accolade manquante tolérée)', () => {
    const { places } = parseMyMapsCsv(CSV);
    expect(places[1]!.notes).toBe('http://www.bruxelles.be/dwnld/67170955/BLONDIN.JPG');
    expect(places[2]!.notes).toBe('http://www.bruxelles.be/dwnld/42134758/BOULE.JPG');
    expect(places[3]!.notes).toBe('http://www.bruxelles.be/dwnld/50055124/Monsieur%20Jean.jpg');
  });

  it('champs entre guillemets : virgules, guillemets doublés et retours à la ligne', () => {
    const csv =
      '﻿WKT,name,description\r\n"POINT (2 48)","Café ""Le Rond""","Ligne 1, suite\r\nLigne 2"\r\n';
    const { places } = parseMyMapsCsv(csv);
    expect(places).toEqual([
      { name: 'Café "Le Rond"', lat: 48, lng: 2, notes: 'Ligne 1, suite\nLigne 2' },
    ]);
  });

  it('guillemet au milieu d’un champ non cité : gardé tel quel, sans décaler les lignes suivantes', () => {
    const csv = ['WKT,nom', '"POINT (2 48)",Écran 5" géant', '"POINT (3 49)",Suivant'].join('\n');
    expect(parseMyMapsCsv(csv).places.map((p) => p.name)).toEqual(['Écran 5" géant', 'Suivant']);
  });

  it('description piégée (accolades sans fin, très longue) : analysée vite et coupée', () => {
    const evil = '{{|'.repeat(20000);
    const csv = ['WKT,nom,description', `"POINT (2 48)",A,"${evil}"`].join('\n');
    const start = Date.now();
    const { places } = parseMyMapsCsv(csv);
    expect(Date.now() - start).toBeLessThan(500);
    expect(places[0]!.notes.length).toBeLessThanOrEqual(5000);
  });

  it('description HTML : balises retirées, <br> en retour à la ligne, entités décodées', () => {
    const csv =
      'WKT,nom,description\n"POINT (2 48)",A,"<b>Fresque</b><br>rue d&#39;Arenberg &amp; co"';
    expect(parseMyMapsCsv(csv).places[0]!.notes).toBe("Fresque\nrue d'Arenberg & co");
  });

  it('colonnes supplémentaires du tableau My Maps : ajoutées aux notes (« Colonne : valeur »)', () => {
    const csv = 'WKT,nom,description,Auteur,Année\n"POINT (2 48)",A,Belle fresque,Franquin,\n';
    expect(parseMyMapsCsv(csv).places[0]!.notes).toBe('Belle fresque\nAuteur : Franquin');
  });

  it('accepte des colonnes latitude / longitude à la place du WKT', () => {
    const csv = 'Nom;Latitude;Longitude\nTour;48,8584;2,2945\n';
    expect(parseMyMapsCsv(csv).places).toEqual([
      { name: 'Tour', lat: 48.8584, lng: 2.2945, notes: '' },
    ]);
    const csv2 = 'name,lat,lng\nA,48.1,2.5\n';
    expect(parseMyMapsCsv(csv2).places[0]).toMatchObject({ lat: 48.1, lng: 2.5 });
  });

  it('ignore (et compte) les lignes, polygones et coordonnées invalides ou absentes', () => {
    const csv = [
      'WKT,nom',
      '"LINESTRING (4.3 50.8, 4.4 50.9)",Trajet',
      '"POLYGON ((4 50, 5 50, 5 51, 4 50))",Zone',
      '"POINT (200 50)",Hors limites',
      ',Sans point',
      '"POINT Z (4.35 50.85 12)",Avec altitude',
    ].join('\n');
    const { places, skipped } = parseMyMapsCsv(csv);
    expect(places).toEqual([{ name: 'Avec altitude', lat: 50.85, lng: 4.35, notes: '' }]);
    expect(skipped).toBe(4);
  });

  it('nom absent : « Lieu sans nom » ; nom trop long : coupé à 200 caractères', () => {
    const csv = `WKT,nom\n"POINT (2 48)",\n"POINT (2 48)",${'x'.repeat(250)}\n`;
    const { places } = parseMyMapsCsv(csv);
    expect(places[0]!.name).toBe('Lieu sans nom');
    expect(places[1]!.name).toHaveLength(200);
  });

  it('erreurs : fichier vide, sans colonne de coordonnées, sans aucun point', () => {
    expect(() => parseMyMapsCsv('')).toThrow(MyMapsImportError);
    expect(() => parseMyMapsCsv('nom,description\nA,B\n')).toThrow(/coordonnées/);
    expect(() => parseMyMapsCsv('WKT,nom\n"LINESTRING (1 2, 3 4)",A\n')).toThrow(/Aucun point/);
  });

  it(`refuse plus de ${MYMAPS_IMPORT_MAX} points`, () => {
    const rows = Array.from({ length: MYMAPS_IMPORT_MAX + 1 }, (_, i) => `"POINT (2 48)",P${i}`);
    expect(() => parseMyMapsCsv(['WKT,nom', ...rows].join('\n'))).toThrow(/500/);
  });
});

describe('parseMyMapsKml', () => {
  it('lit les repères (Placemark) ponctuels de tous les calques ; notes depuis description et données', () => {
    const { places, skipped } = parseMyMapsKml(KML);
    expect(skipped).toBe(1);
    expect(places).toEqual([
      {
        name: 'Gaston Lagaffe',
        lat: 50.8492461098,
        lng: 4.3537402153,
        notes: "Fresque de Franquin\nrue de l'Écuyer\nAuteur : Franquin",
      },
      { name: 'Centre belge de la BD', lat: 50.851, lng: 4.3594, notes: '' },
    ]);
  });

  it('un repère seul (sans dossier) est lu aussi', () => {
    const kml =
      '<kml><Placemark><name>A</name><Point><coordinates>2,48</coordinates></Point></Placemark></kml>';
    expect(parseMyMapsKml(kml).places).toEqual([{ name: 'A', lat: 48, lng: 2, notes: '' }]);
  });

  it('XML invalide : erreur explicite', () => {
    expect(() => parseMyMapsKml('<kml><Placemark>')).toThrow(/KML illisible/);
  });
});

describe('parseMyMapsFile', () => {
  it('choisit l’analyse d’après l’extension ou le contenu', () => {
    expect(parseMyMapsFile('Parcours.csv', CSV).places).toHaveLength(4);
    expect(parseMyMapsFile('Carte.kml', KML).places).toHaveLength(2);
    expect(parseMyMapsFile('export', KML).places).toHaveLength(2);
  });

  it('KMZ (archive) : message qui explique comment exporter en KML', () => {
    expect(() => parseMyMapsFile('Carte.kmz', 'PK\u0003\u0004...')).toThrow(/KML/);
    expect(() => parseMyMapsFile('Carte', 'PK\u0003\u0004...')).toThrow(/KMZ/);
  });
});

describe('IdeasImport', () => {
  const place = { name: 'A', lat: 48, lng: 2 };
  const id = '0b8f3c2e-4a8e-4c43-9d2f-3f1a2b3c4d5e';

  it('accepte un dossier existant, la racine des idées ou un nouveau dossier', () => {
    expect(IdeasImport.parse({ parentId: id, places: [place] })).toMatchObject({
      parentId: id,
      places: [{ name: 'A', lat: 48, lng: 2, notes: '' }],
    });
    expect(IdeasImport.parse({ places: [place] }).parentId).toBeNull();
    expect(IdeasImport.parse({ newGroup: { name: 'BD' }, places: [place] }).newGroup).toEqual({
      name: 'BD',
    });
  });

  it('refuse : dossier existant et nouveau à la fois, liste vide ou trop longue, point invalide', () => {
    expect(
      IdeasImport.safeParse({ parentId: id, newGroup: { name: 'X' }, places: [place] }).success,
    ).toBe(false);
    expect(IdeasImport.safeParse({ places: [] }).success).toBe(false);
    const many = Array.from({ length: MYMAPS_IMPORT_MAX + 1 }, () => place);
    expect(IdeasImport.safeParse({ places: many }).success).toBe(false);
    expect(IdeasImport.safeParse({ places: [{ ...place, lat: 95 }] }).success).toBe(false);
  });

  it('cible un jour (dayId), les idées par défaut', () => {
    expect(IdeasImport.parse({ places: [place] }).dayId).toBeNull();
    expect(IdeasImport.parse({ dayId: id, places: [place] }).dayId).toBe(id);
    expect(IdeasImport.safeParse({ dayId: 'pas-un-uuid', places: [place] }).success).toBe(false);
  });
});
