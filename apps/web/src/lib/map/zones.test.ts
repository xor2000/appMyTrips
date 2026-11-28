import { describe, expect, it } from 'vitest';
import { makeZone } from '#lib/test/fixtures.ts';
import {
  addDrawPoint,
  closesRing,
  draftFeatureCollection,
  insertVertex,
  midpoints,
  moveVertex,
  removeVertex,
  zoneFeatureCollection,
  type LngLat,
} from './zones';

/** Projection factice : 1 degré = 1000 px (pour raisonner en pixels). */
const project = ([lng, lat]: LngLat) => ({ x: lng * 1000, y: -lat * 1000 });

const SQUARE: LngLat[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

describe('zoneFeatureCollection', () => {
  it('un polygone fermé par zone, avec sa couleur réelle, son opacité et son identifiant', () => {
    const zone = makeZone({ id: 'z9', color: 2, opacity: 0.5 });
    const fc = zoneFeatureCollection([zone], (v) => `couleur(${v})`, null);
    expect(fc.features).toHaveLength(1);
    const f = fc.features[0]!;
    expect(f.properties).toMatchObject({
      id: 'z9',
      color: 'couleur(--leg-3)',
      opacity: 0.5,
      highlighted: false,
    });
    expect(f.geometry.type).toBe('Polygon');
    const ring = (f.geometry.coordinates as LngLat[][])[0]!;
    expect(ring).toHaveLength(zone.points.length + 1);
    expect(ring.at(-1)).toEqual(ring[0]);
  });

  it('zone mise en évidence (popup ouverte ou forme en cours de modification) : marquée', () => {
    const fc = zoneFeatureCollection([makeZone({ id: 'a' }), makeZone({ id: 'b' })], String, 'b');
    expect(fc.features.map((f) => f.properties?.highlighted)).toEqual([false, true]);
  });

  it('zone exclue (sa forme est en cours de modification) : non dessinée', () => {
    const fc = zoneFeatureCollection(
      [makeZone({ id: 'a' }), makeZone({ id: 'b' })],
      String,
      null,
      'a',
    );
    expect(fc.features.map((f) => f.properties?.id)).toEqual(['b']);
  });
});

describe('tracé d’une zone', () => {
  it('ajoute les sommets ; un clic sur le dernier sommet (double-clic) est ignoré', () => {
    let pts: LngLat[] = [];
    pts = addDrawPoint(pts, [0, 0], project, 6);
    pts = addDrawPoint(pts, [1, 0], project, 6);
    pts = addDrawPoint(pts, [1.002, 0.001], project, 6);
    expect(pts).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('un clic près du premier sommet ferme la zone, à partir de trois sommets', () => {
    expect(closesRing(SQUARE.slice(0, 2), [0.001, 0], project, 6)).toBe(false);
    expect(closesRing(SQUARE.slice(0, 3), [0.003, 0.002], project, 6)).toBe(true);
    expect(closesRing(SQUARE.slice(0, 3), [0.5, 0.5], project, 6)).toBe(false);
  });

  it('brouillon : ligne qui suit le curseur, polygone dès trois sommets, sommets numérotés', () => {
    const two = draftFeatureCollection(SQUARE.slice(0, 2), [0.5, 0.5], false);
    expect(two.features.map((f) => f.geometry.type)).toEqual(['LineString', 'Point', 'Point']);
    expect(two.features[0]!.geometry.coordinates).toEqual([
      [0, 0],
      [1, 0],
      [0.5, 0.5],
    ]);
    const three = draftFeatureCollection(SQUARE.slice(0, 3), null, false);
    expect(three.features[0]!.geometry.type).toBe('Polygon');
    expect(three.features.filter((f) => f.properties?.role === 'vertex')).toHaveLength(3);
    expect(three.features.filter((f) => f.properties?.role === 'midpoint')).toHaveLength(0);
  });

  it('modification de la forme : sommets et points milieux (pour en ajouter)', () => {
    const fc = draftFeatureCollection(SQUARE, null, true);
    const mids = fc.features.filter((f) => f.properties?.role === 'midpoint');
    expect(mids).toHaveLength(4);
    expect(mids.map((f) => f.properties?.index)).toEqual([0, 1, 2, 3]);
    expect(fc.features.filter((f) => f.properties?.role === 'vertex')).toHaveLength(4);
  });
});

describe('édition des sommets', () => {
  it('points milieux de chaque côté, côté de fermeture compris', () => {
    expect(midpoints(SQUARE)).toEqual([
      [0.5, 0],
      [1, 0.5],
      [0.5, 1],
      [0, 0.5],
    ]);
  });

  it('déplacer, insérer après un sommet, retirer un sommet', () => {
    expect(moveVertex(SQUARE, 2, [2, 2])[2]).toEqual([2, 2]);
    expect(SQUARE[2]).toEqual([1, 1]);
    expect(insertVertex(SQUARE, 3, [-1, 0.5])).toEqual([...SQUARE, [-1, 0.5]]);
    expect(insertVertex(SQUARE, 0, [0.5, -1])[1]).toEqual([0.5, -1]);
    expect(removeVertex(SQUARE, 1)).toEqual([
      [0, 0],
      [1, 1],
      [0, 1],
    ]);
  });

  it('jamais moins de trois sommets', () => {
    expect(removeVertex(SQUARE.slice(0, 3), 0)).toEqual(SQUARE.slice(0, 3));
  });
});
