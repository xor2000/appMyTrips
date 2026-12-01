import { describe, expect, it, vi } from 'vitest';
import { days, makeLeg, makePoi, makeStay, makeStep, makeZone } from '#lib/test/fixtures.ts';
import {
  legPopupContent,
  placeAtPoint,
  placePopupContent,
  poiPopupContent,
  stayPopupContent,
  stepPopupContent,
  zonePopupContent,
} from './popups';

const labels = (c: { actions: { label: string }[] }) => c.actions.map((a) => a.label);

describe('stepPopupContent (comme buildPoiPopup de la référence)', () => {
  const handlers = { edit: vi.fn(), remove: vi.fn() };

  it('étape d’un jour : « type · jour », nom, notes, couleur, Modifier et Supprimer', () => {
    const c = stepPopupContent(
      makeStep({ dayId: 'd2', notes: 'Billet coupe-file' }),
      days,
      true,
      handlers,
    );
    expect(c).toMatchObject({
      kind: 'step',
      category: 'Musée · J2',
      title: 'Musée du Louvre',
      notes: 'Billet coupe-file',
      color: '--type-museum',
      // Comme la popup du clic droit : icône du type à gauche du nom, adresse.
      icon: 'museum',
      address: 'Rue de Rivoli, 75001 Paris',
      meta: [],
      chip: null,
    });
    expect(labels(c)).toEqual(['Modifier', 'Supprimer']);
    c.actions[0]!.run();
    expect(handlers.edit).toHaveBeenCalledWith('s1');
    c.actions[1]!.run();
    expect(handlers.remove).toHaveBeenCalledWith('s1');
  });

  it('idée : « Idée » ; sans type : « Lieu » et couleur neutre ; jour inconnu : type seul', () => {
    expect(stepPopupContent(makeStep({ dayId: null }), days, true, handlers).category).toBe(
      'Musée · Idée',
    );
    const untyped = stepPopupContent(makeStep({ type: null }), days, true, handlers);
    expect(untyped.category).toBe('Lieu · J1');
    expect(untyped.color).toBe('--type-transport');
    expect(untyped.icon).toBeUndefined();
    expect(
      stepPopupContent(makeStep({ address: null }), days, true, handlers).address,
    ).toBeUndefined();
    expect(stepPopupContent(makeStep({ dayId: 'x' }), days, true, handlers).category).toBe('Musée');
  });

  it('photo : URL transmise, absente sinon', () => {
    expect(stepPopupContent(makeStep(), days, true, handlers, '/p/1').photo).toBe('/p/1');
    expect(stepPopupContent(makeStep(), days, true, handlers).photo).toBeUndefined();
  });

  it('lecture seule : aucune action', () => {
    expect(stepPopupContent(makeStep(), days, false, handlers).actions).toEqual([]);
  });
});

describe('legPopupContent (comme buildRoutePopup de la référence)', () => {
  const handlers = { edit: vi.fn(), remove: vi.fn() };
  const names = { from: 'Musée du Louvre', to: 'Musée d’Orsay' };

  it('« mode · jour », départ → arrivée, distance · durée, Modifier et Supprimer', () => {
    const c = legPopupContent(makeLeg(), '--leg-3', names, 'J1', true, handlers);
    expect(c).toMatchObject({
      kind: 'leg',
      category: 'Voiture · J1',
      title: 'Musée du Louvre → Musée d’Orsay',
      meta: ['72 km', '1 h 15'],
      // Couleur du trajet (celle de son tracé), comme la couche dans la référence.
      color: '--leg-3',
      chip: null,
      notes: '',
    });
    expect(labels(c)).toEqual(['Modifier', 'Supprimer']);
    c.actions[1]!.run();
    expect(handlers.remove).toHaveBeenCalledWith('l1');
  });

  it('estimé ou forcé en pastille (le « Tracé direct » de la référence) ; lignes en notes', () => {
    const c = legPopupContent(
      makeLeg({ mode: 'train', distanceM: null, durationSource: 'estimate', summary: 'TER 17611' }),
      '--leg-1',
      names,
      null,
      true,
      handlers,
    );
    expect(c.category).toBe('Train');
    expect(c.meta).toEqual(['1 h 15']);
    expect(c.chip).toEqual({ label: 'estimé', check: false });
    expect(c.notes).toBe('TER 17611');
  });

  it('lecture seule : aucune action', () => {
    expect(legPopupContent(makeLeg(), '--leg-1', names, 'J1', false, handlers).actions).toEqual([]);
  });
});

describe('poiPopupContent (comme buildDiscoverPopup de la référence)', () => {
  const handlers = { addToDay: vi.fn(), addToIdeas: vi.fn(), remove: vi.fn() };

  it('pas encore ajouté : type et icône, nom, adresse, source à part, Ajouter au jour et aux idées', () => {
    const c = poiPopupContent(
      makePoi({ address: '107 rue de Rivoli' }),
      false,
      'J2',
      true,
      handlers,
    );
    expect(c).toMatchObject({
      kind: 'poi',
      category: 'Musée',
      icon: 'museum',
      source: 'OpenStreetMap',
      title: 'Musée des Arts décoratifs',
      notes: '107 rue de Rivoli',
      color: '--type-museum',
      chip: null,
    });
    expect(labels(c)).toEqual(['Ajouter à J2', 'Ajouter aux idées']);
    expect(c.actions.map((a) => a.primary ?? false)).toEqual([true, false]);
    c.actions[0]!.run();
    expect(handlers.addToDay).toHaveBeenCalled();
    c.actions[1]!.run();
    expect(handlers.addToIdeas).toHaveBeenCalled();
  });

  it('vue d’ensemble (sans jour) : seulement « Ajouter aux idées », en principal', () => {
    const c = poiPopupContent(makePoi(), false, null, true, handlers);
    expect(labels(c)).toEqual(['Ajouter aux idées']);
    expect(c.actions[0]!.primary).toBe(true);
  });

  it('déjà ajouté : pastille cochée « Déjà ajouté » et « Supprimer »', () => {
    const c = poiPopupContent(makePoi(), true, 'J2', true, handlers);
    expect(c.chip).toEqual({ label: 'Déjà ajouté', check: true });
    expect(labels(c)).toEqual(['Supprimer']);
    c.actions[0]!.run();
    expect(handlers.remove).toHaveBeenCalled();
  });

  it('source Geoapify ; lecture seule : pastille gardée, aucune action', () => {
    const c = poiPopupContent(makePoi({ source: 'geoapify' }), true, 'J2', false, handlers);
    expect(c.category).toBe('Musée');
    expect(c.source).toBe('Geoapify · OpenStreetMap');
    expect(c.chip?.label).toBe('Déjà ajouté');
    expect(c.actions).toEqual([]);
  });
});

describe('clic droit sur la carte : lieu trouvé par Photon', () => {
  const handlers = { addToDay: vi.fn(), addToIdeas: vi.fn(), remove: vi.fn() };
  const click = { lat: 48.8601, lng: 2.3372 };
  const school = {
    name: 'École élémentaire',
    address: '12 Rue de l’Arbre Sec, 75001 Paris, France',
    lat: 48.8612,
    lng: 2.3401,
    type: 'museum' as const,
    osmRef: 'W42',
  };

  it('lieu de Photon placé au point cliqué (nom, type, adresse et référence gardés)', () => {
    expect(placeAtPoint(school, click)).toEqual({ ...school, ...click });
  });

  it('rien trouvé (ou Photon injoignable) : « Point sur la carte », sans référence', () => {
    expect(placeAtPoint(null, click)).toEqual({
      name: 'Point sur la carte',
      address: null,
      type: 'other',
      osmRef: null,
      ...click,
    });
  });

  it('popup comme un lieu découvert : catégorie, nom, adresse, Ajouter au jour et aux idées', () => {
    const c = placePopupContent(placeAtPoint(school, click), false, 'J1', true, handlers);
    expect(c).toMatchObject({
      kind: 'poi',
      category: 'Musée',
      icon: 'museum',
      source: 'OpenStreetMap',
      title: 'École élémentaire',
      notes: '12 Rue de l’Arbre Sec, 75001 Paris, France',
      color: '--type-museum',
      chip: null,
    });
    expect(labels(c)).toEqual(['Ajouter à J1', 'Ajouter aux idées']);
    c.actions[0]!.run();
    expect(handlers.addToDay).toHaveBeenCalled();
    c.actions[1]!.run();
    expect(handlers.addToIdeas).toHaveBeenCalled();
  });

  it('point sans lieu : pas de mention OpenStreetMap', () => {
    const c = placePopupContent(placeAtPoint(null, click), false, null, true, handlers);
    expect(c.category).toBe('Autre');
    expect(c.icon).toBe('other');
    expect(c.source).toBeUndefined();
    expect(c.title).toBe('Point sur la carte');
    expect(labels(c)).toEqual(['Ajouter aux idées']);
  });

  it('déjà ajouté : pastille « Déjà ajouté » et « Supprimer »', () => {
    const c = placePopupContent(placeAtPoint(school, click), true, 'J1', true, handlers);
    expect(c.chip).toEqual({ label: 'Déjà ajouté', check: true });
    expect(labels(c)).toEqual(['Supprimer']);
  });
});

describe('zonePopupContent (comme la fiche d’un polygone de My Maps)', () => {
  const handlers = { edit: vi.fn(), reshape: vi.fn(), remove: vi.fn() };

  it('titre, description, couleur, aire et périmètre ; Modifier, Modifier la forme, Supprimer', () => {
    const c = zonePopupContent(makeZone(), true, handlers);
    expect(c).toMatchObject({
      kind: 'zone',
      category: 'Zone',
      title: 'Éviter',
      notes: 'Travaux sur la place',
      color: '--leg-4',
      chip: null,
    });
    // Carré d'environ 1,41 km × 1,45 km.
    expect(c.meta).toHaveLength(2);
    expect(c.meta[0]).toMatch(/^2,\d km²$/);
    expect(c.meta[1]).toMatch(/^5,\d km$/);
    expect(labels(c)).toEqual(['Modifier', 'Modifier la forme', 'Supprimer']);
    expect(c.actions.map((a) => a.icon)).toEqual(['edit', 'shape', 'trash']);
    c.actions[0]!.run();
    expect(handlers.edit).toHaveBeenCalledWith('z1');
    c.actions[1]!.run();
    expect(handlers.reshape).toHaveBeenCalledWith('z1');
    c.actions[2]!.run();
    expect(handlers.remove).toHaveBeenCalledWith('z1');
  });

  it('lecture seule : aucune action', () => {
    expect(zonePopupContent(makeZone(), false, handlers).actions).toEqual([]);
  });
});

describe('stayPopupContent (marqueur « H » d’un hébergement)', () => {
  it('« Hébergement », nom, adresse, dates d’arrivée et de départ, notes, Modifier', () => {
    const edit = vi.fn();
    const c = stayPopupContent(
      makeStay({ address: 'Les Contamines', notes: 'Clé chez le voisin' }),
      true,
      { edit },
    );
    expect(c).toMatchObject({
      kind: 'stay',
      category: 'Hébergement',
      color: '--type-hotel',
      icon: 'hotel',
      title: 'Chalet de Cotagne',
      address: 'Les Contamines',
      notes: 'Clé chez le voisin',
      meta: ['Arrivée 10 juillet 2026 · 17:00', 'Départ 12 juillet 2026 · 10:00'],
      chip: null,
    });
    expect(labels(c)).toEqual(['Modifier']);
    c.actions[0]!.run();
    expect(edit).toHaveBeenCalledWith('h1');
  });

  it('lecture seule : aucune action', () => {
    expect(stayPopupContent(makeStay(), false, { edit: vi.fn() }).actions).toEqual([]);
  });
});
