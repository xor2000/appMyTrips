import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { days, makeStep } from '#lib/test/fixtures.ts';
import StepEditor from './StepEditor.svelte';

function setup(
  step = makeStep(),
  onPickOnMap: () => Promise<{ lat: number; lng: number } | null> = vi.fn().mockResolvedValue(null),
  extra: Record<string, unknown> = {},
) {
  const props = {
    step,
    days,
    onPickOnMap,
    onUploadPhoto: vi.fn().mockResolvedValue(undefined),
    onRemovePhoto: vi.fn().mockResolvedValue(undefined),
    ...extra,
    onSave: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    onImportGpx: vi.fn().mockResolvedValue(undefined),
    onRemoveGpx: vi.fn().mockResolvedValue(undefined),
  };
  render(StepEditor, { props });
  return props;
}

/** Onglet « Organisation » (position, planning, réservation). */
const organisation = () => fireEvent.click(screen.getByRole('tab', { name: 'Organisation' }));

describe('StepEditor', () => {
  it('pré-remplit les champs de l’étape', () => {
    setup(makeStep({ bookingRef: 'AB12', notes: 'Coupe-file' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier l’étape' });
    const sub = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
    expect(sub?.textContent).toBe('Mettez à jour les informations de cette étape.');
    expect((screen.getByLabelText('Nom du lieu') as HTMLInputElement).value).toBe(
      'Musée du Louvre',
    );
    expect((screen.getByRole('radio', { name: 'Musée' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Latitude') as HTMLInputElement).value).toBe('48.860600');
    expect((screen.getByLabelText('Longitude') as HTMLInputElement).value).toBe('2.337600');
    expect((screen.getByLabelText('Durée sur place (min)') as HTMLInputElement).value).toBe('120');
    expect((screen.getByLabelText('N° de réservation') as HTMLInputElement).value).toBe('AB12');
    expect((screen.getByLabelText('Jour') as HTMLSelectElement).value).toBe('d1');
  });

  it('deux onglets : « Le lieu » (nom, catégorie, notes, photo) puis « Organisation »', async () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Modifier l’étape' });
    expect(dialog.classList.contains('wide')).toBe(true);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Le lieu', 'Organisation']);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    const lieu = screen.getByRole('tabpanel', { name: 'Le lieu' });
    expect(lieu.contains(screen.getByLabelText('Nom du lieu'))).toBe(true);
    expect(lieu.contains(screen.getByRole('radio', { name: 'Musée' }))).toBe(true);
    expect(lieu.contains(screen.getByLabelText('Notes'))).toBe(true);
    expect(lieu.contains(screen.getByLabelText(/photo/))).toBe(true);
    // Pas d'« À propos » dans la fenêtre du lieu (consultation : fiche « Informations »).
    expect(screen.queryByText('À propos')).toBeNull();

    await organisation();
    expect(screen.getByRole('tab', { name: 'Organisation' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const section = (name: string) => screen.getByRole('region', { name });
    expect(section('Planning').contains(screen.getByLabelText('Jour'))).toBe(true);
    expect(section('Planning').contains(screen.getByLabelText('Heure fixe'))).toBe(true);
    expect(section('Position').contains(screen.getByLabelText('Latitude'))).toBe(true);
    expect(
      section('Position').contains(screen.getByRole('button', { name: 'Choisir sur la carte' })),
    ).toBe(true);
    const infos = section('Réservation et horaires');
    expect(infos.contains(screen.getByLabelText('N° de réservation'))).toBe(true);
    expect(infos.contains(screen.getByLabelText('Horaires d’ouverture'))).toBe(true);
  });

  it('saisies gardées en changeant d’onglet, et toutes envoyées', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Nom du lieu'), { target: { value: 'Louvre' } });
    await organisation();
    await fireEvent.input(screen.getByLabelText('N° de réservation'), {
      target: { value: 'ZZ9' },
    });
    await fireEvent.click(screen.getByRole('tab', { name: 'Le lieu' }));
    expect((screen.getByLabelText('Nom du lieu') as HTMLInputElement).value).toBe('Louvre');
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Louvre', bookingRef: 'ZZ9' }),
    );
  });

  it('erreur de saisie : l’onglet du champ en cause s’affiche, marqué d’une pastille', async () => {
    setup();
    await fireEvent.input(screen.getByLabelText('Nom du lieu'), { target: { value: ' ' } });
    await organisation();
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByRole('alert').textContent).toBe('Le nom est obligatoire.');
    expect(screen.getByRole('tab', { name: /Le lieu/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText('contient une erreur')).toBeTruthy();
  });

  it('erreur de saisie : le champ en cause est marqué, relié au message et reçoit le focus', async () => {
    setup();
    const nameInput = screen.getByLabelText('Nom du lieu');
    await fireEvent.input(nameInput, { target: { value: ' ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    const message = document.getElementById(nameInput.getAttribute('aria-describedby') ?? '');
    expect(message?.textContent).toBe('Le nom est obligatoire.');
    expect(document.activeElement).toBe(nameInput);
    // Le champ corrigé n'est plus marqué.
    await fireEvent.input(nameInput, { target: { value: 'Louvre' } });
    expect(nameInput.getAttribute('aria-invalid')).toBeNull();
  });

  it('lien de réservation invalide : champ marqué dans l’onglet Organisation', async () => {
    setup();
    await organisation();
    const url = screen.getByLabelText('Lien de réservation');
    await fireEvent.input(url, { target: { value: 'www.exemple.fr' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(url.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(url);
    expect(screen.getByLabelText('Nom du lieu').getAttribute('aria-invalid')).toBeNull();
  });

  it('photo du lieu : aperçu, remplacer (envoyée aussitôt) et retirer', async () => {
    const props = setup(makeStep({ photo: 'p1' }), undefined, {
      photoUrl: '/api/trips/t1/steps/s1/photo/p1',
    });
    const img = screen.getByRole('img', { name: 'Musée du Louvre' }) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/trips/t1/steps/s1/photo/p1');
    const file = new File([new Uint8Array([1])], 'orsay.jpg', { type: 'image/jpeg' });
    await fireEvent.change(screen.getByLabelText('Remplacer la photo'), {
      target: { files: [file] },
    });
    expect(props.onUploadPhoto).toHaveBeenCalledWith(file);
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer la photo' }));
    expect(props.onRemovePhoto).toHaveBeenCalled();
  });

  it('sans photo : « Ajouter une photo », pas de « Retirer »', () => {
    setup();
    expect(screen.getByLabelText('Ajouter une photo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retirer la photo' })).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('n’envoie que les champs modifiés', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Durée sur place (min)'), {
      target: { value: '150' },
    });
    await fireEvent.click(screen.getByLabelText('Heure fixe'));
    await fireEvent.input(screen.getByLabelText('Heure'), { target: { value: '10:30' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ durationMin: 150, fixedStart: '10:30' });
  });

  it('déplace l’étape vers un autre jour ou vers les idées', async () => {
    const props = setup();
    await fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ dayId: null });
  });

  it('affiche et modifie les horaires d’ouverture', async () => {
    const props = setup(makeStep({ openingHours: 'Mo-Su 09:00-18:00' }));
    const field = screen.getByLabelText('Horaires d’ouverture') as HTMLInputElement;
    expect(field.value).toBe('Mo-Su 09:00-18:00');
    await fireEvent.input(field, { target: { value: 'Mo,We-Su 09:00-18:00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ openingHours: 'Mo,We-Su 09:00-18:00' });
  });

  it('autre modification : l’entité Wikidata du lieu reste', async () => {
    const props = setup(makeStep({ wikidata: 'Q19675' }));
    await fireEvent.input(screen.getByLabelText('Durée sur place (min)'), {
      target: { value: '90' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenLastCalledWith({ durationMin: 90 });
  });

  it('lieu renommé : patch avec wikidata null', async () => {
    const props = setup(makeStep({ wikidata: 'Q19675' }));
    await fireEvent.input(screen.getByLabelText('Nom du lieu'), { target: { value: 'Autre' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ name: 'Autre', wikidata: null });
  });

  it('retire l’heure fixe', async () => {
    const props = setup(makeStep({ fixedStart: '09:00' }));
    await fireEvent.click(screen.getByLabelText('Heure fixe'));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ fixedStart: null });
  });

  it('refuse un lien de réservation invalide', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Lien de réservation'), {
      target: { value: 'pas un lien' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/lien/i);
  });

  it('catégorie en grille de boutons (icône et libellé), comme la maquette', async () => {
    const props = setup();
    const group = screen.getByRole('group', { name: 'Catégorie' });
    expect(group.querySelectorAll('input[type="radio"]')).toHaveLength(17);
    expect(group.querySelectorAll('svg')).toHaveLength(17);
    await fireEvent.click(screen.getByRole('radio', { name: 'Restaurant' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ type: 'restaurant' });
  });

  it('latitude et longitude modifiables (ensemble)', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Latitude'), { target: { value: '48.8611' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ lat: 48.8611, lng: 2.3376 });
  });

  it('refuse une latitude hors limites', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Latitude'), { target: { value: '95' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/latitude/i);
    expect(screen.getByRole('tab', { name: /Organisation/ }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('nouvelle position en cliquant sur la carte : fenêtre masquée le temps du choix', async () => {
    let place: (p: { lat: number; lng: number } | null) => void = () => {};
    const pick = vi.fn(
      () => new Promise<{ lat: number; lng: number } | null>((resolve) => (place = resolve)),
    );
    const props = setup(makeStep(), pick);
    await organisation();
    await fireEvent.click(screen.getByRole('button', { name: 'Choisir sur la carte' }));
    expect(pick).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    place({ lat: 48.85837009, lng: 2.29448128 });
    await vi.waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    expect((screen.getByLabelText('Latitude') as HTMLInputElement).value).toBe('48.858370');
    expect((screen.getByLabelText('Longitude') as HTMLInputElement).value).toBe('2.294481');
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ lat: 48.85837, lng: 2.294481 });
  });

  it('choix sur la carte annulé : position inchangée', async () => {
    const props = setup(makeStep(), vi.fn().mockResolvedValue(null));
    await organisation();
    await fireEvent.click(screen.getByRole('button', { name: 'Choisir sur la carte' }));
    await vi.waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    expect((screen.getByLabelText('Latitude') as HTMLInputElement).value).toBe('48.860600');
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
  });

  it('pied de fenêtre comme la maquette : Supprimer, Annuler, Enregistrer', () => {
    setup();
    const labels = Array.from(document.querySelectorAll('.actions button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(labels).toEqual(['Supprimer', 'Annuler', 'Enregistrer']);
  });

  it('supprime l’étape', async () => {
    const props = setup();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(props.onDelete).toHaveBeenCalled();
  });
});

const HIKE = makeStep({
  type: 'hike',
  name: 'Tournette',
  durationMin: 215,
  gpx: {
    stats: {
      distanceM: 12_400,
      ascentM: 620,
      descentM: 20,
      minEle: 450,
      maxEle: 1070,
      isLoop: false,
      pointCount: 1200,
    },
    track: [
      [45.9, 6.13, 450],
      [45.95, 6.2, 1070],
    ],
  },
});

describe('StepEditor · randonnée', () => {
  it('affiche distance, D+, profil, et coche le dénivelé', async () => {
    const props = setup(HIKE);
    await organisation();
    expect(screen.getByText(/12,4 km · D\+ 620 m · D− 20 m/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /Profil altimétrique/ })).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Inclure le dénivelé (+1 h / 600 m)'));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(props.onSave).toHaveBeenCalledWith({ useElevation: true });
  });

  it('dénivelé inconnu : option désactivée', () => {
    setup(
      makeStep({
        type: 'hike',
        gpx: { ...HIKE.gpx!, stats: { ...HIKE.gpx!.stats, ascentM: null } },
      }),
    );
    expect(
      (screen.getByLabelText('Inclure le dénivelé (+1 h / 600 m)') as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it('importe un GPX et retire le tracé', async () => {
    const props = setup(HIKE);
    const file = new File(['<gpx/>'], 'tour.gpx', { type: 'application/gpx+xml' });
    await fireEvent.change(screen.getByLabelText('Importer un GPX'), { target: { files: [file] } });
    expect(props.onImportGpx).toHaveBeenCalledWith(file);
    await organisation();
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le GPX' }));
    expect(props.onRemoveGpx).toHaveBeenCalled();
  });

  it('une étape qui n’est pas une randonnée n’a pas d’import GPX', () => {
    setup();
    expect(screen.queryByLabelText('Importer un GPX')).toBeNull();
  });
});

describe('StepEditor en création (bouton « Ajouter un lieu » de la carte)', () => {
  /** Lieu choisi à l'étape précédente, en brouillon d'étape (sans identifiant). */
  const draft = () =>
    makeStep({
      id: '',
      dayId: 'd2',
      osmRef: 'W1',
      durationMin: 120,
      address: 'Rue de Rivoli, 75001 Paris',
    });

  function create(overrides: Record<string, unknown> = {}) {
    const props = {
      step: draft(),
      days,
      mode: 'create' as const,
      stayDate: '2026-07-11',
      onCreate: vi.fn().mockResolvedValue(undefined),
      onSave: vi.fn(),
      onClose: vi.fn(),
      onPickOnMap: vi.fn().mockResolvedValue(null),
      readGpx: vi.fn().mockResolvedValue({ name: 'Tournette', gpx: HIKE.gpx }),
      ...overrides,
    };
    render(StepEditor, { props });
    return props;
  }

  it('fenêtre « Nouveau lieu » : bouton « Ajouter », pas de « Supprimer », champs du lieu', () => {
    create();
    expect(screen.getByRole('dialog', { name: 'Nouveau lieu' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull();
    expect((screen.getByLabelText('Nom du lieu') as HTMLInputElement).value).toBe(
      'Musée du Louvre',
    );
    expect((screen.getByLabelText('Jour') as HTMLSelectElement).value).toBe('d2');
    expect(screen.getByText('Rue de Rivoli, 75001 Paris')).toBeTruthy();
    // Mêmes onglets qu'en modification.
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual([
      'Le lieu',
      'Organisation',
    ]);
  });

  it('lieu venu d’Explorer : entité Wikidata et horaires repris à la création', async () => {
    const props = create({
      step: { ...draft(), wikidata: 'Q19675', openingHours: 'Tu-Su 09:00-18:00' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate.mock.calls[0]![0].input).toMatchObject({
      wikidata: 'Q19675',
      openingHours: 'Tu-Su 09:00-18:00',
    });
  });

  it('lieu d’Explorer renommé avant l’ajout : entité Wikidata non reprise', async () => {
    const props = create({ step: { ...draft(), wikidata: 'Q19675' } });
    await fireEvent.input(screen.getByLabelText('Nom du lieu'), { target: { value: 'Autre' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate.mock.calls[0]![0].input.wikidata).toBeUndefined();
  });

  it('envoie l’étape complète ; la durée suit le type tant qu’elle n’est pas saisie', async () => {
    const props = create();
    await fireEvent.click(screen.getByRole('radio', { name: 'Restaurant' }));
    expect((screen.getByLabelText('Durée sur place (min)') as HTMLInputElement).value).toBe('90');
    await fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate).toHaveBeenCalledWith({
      kind: 'step',
      input: expect.objectContaining({
        dayId: null,
        type: 'restaurant',
        name: 'Musée du Louvre',
        lat: 48.8606,
        lng: 2.3376,
        address: 'Rue de Rivoli, 75001 Paris',
        osmRef: 'W1',
        fixedStart: null,
        notes: '',
      }),
    });
    // Durée non saisie : celle du type, calculée par l'API.
    expect(props.onCreate.mock.calls[0]![0].input.durationMin).toBeUndefined();
  });

  it('photo choisie à la création : aperçu, envoyée avec le lieu', async () => {
    const createObjectURL = vi.fn(() => 'blob:apercu');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const props = create();
    const file = new File([new Uint8Array([1])], 'louvre.jpg', { type: 'image/jpeg' });
    await fireEvent.change(screen.getByLabelText('Ajouter une photo'), {
      target: { files: [file] },
    });
    const img = screen.getByRole('img', { name: 'Musée du Louvre' }) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:apercu');
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate.mock.calls[0]![0]).toMatchObject({ kind: 'step', photo: file });
    vi.unstubAllGlobals();
  });

  it('une durée saisie est envoyée telle quelle', async () => {
    const props = create();
    await fireEvent.input(screen.getByLabelText('Durée sur place (min)'), {
      target: { value: '45' },
    });
    await fireEvent.click(screen.getByRole('radio', { name: 'Parc' }));
    expect((screen.getByLabelText('Durée sur place (min)') as HTMLInputElement).value).toBe('45');
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate.mock.calls[0]![0].input.durationMin).toBe(45);
  });

  it('catégorie « Séjour » : champs du séjour sur plusieurs jours, envoi d’un séjour', async () => {
    const props = create();
    await fireEvent.click(screen.getByRole('radio', { name: 'Séjour' }));
    expect(screen.queryByLabelText('Jour')).toBeNull();
    expect(screen.queryByLabelText('Durée sur place (min)')).toBeNull();
    expect((screen.getByLabelText('Arrivée le') as HTMLInputElement).value).toBe('2026-07-11');
    expect((screen.getByLabelText('Départ le') as HTMLInputElement).value).toBe('2026-07-12');
    await fireEvent.input(screen.getByLabelText('Départ le'), { target: { value: '2026-07-13' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate).toHaveBeenCalledWith({
      kind: 'stay',
      values: expect.objectContaining({
        name: 'Musée du Louvre',
        lat: 48.8606,
        lng: 2.3376,
        address: 'Rue de Rivoli, 75001 Paris',
        checkInDate: '2026-07-11',
        checkInTime: '17:00',
        checkOutDate: '2026-07-13',
        checkOutTime: '10:00',
        bookingRef: null,
      }),
    });
  });

  it('séjour : le départ doit suivre l’arrivée', async () => {
    const props = create();
    await fireEvent.click(screen.getByRole('radio', { name: 'Séjour' }));
    await fireEvent.input(screen.getByLabelText('Départ le'), { target: { value: '2026-07-11' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/départ/i);
  });

  it('randonnée : un GPX facultatif s’importe dès la création', async () => {
    const props = create();
    await fireEvent.click(screen.getByRole('radio', { name: 'Randonnée' }));
    const file = new File(['<gpx/>'], 'tournette.gpx', { type: 'application/gpx+xml' });
    await fireEvent.change(screen.getByLabelText('Importer un GPX'), { target: { files: [file] } });
    await screen.findByText(/12,4 km/);
    expect(props.readGpx).toHaveBeenCalledWith(file);
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(props.onCreate).toHaveBeenCalledWith({
      kind: 'step',
      input: expect.objectContaining({ type: 'hike', gpx: HIKE.gpx }),
    });
  });

  it('en modification, pas de catégorie « Séjour »', () => {
    setup();
    expect(screen.queryByRole('radio', { name: 'Séjour' })).toBeNull();
  });

  describe('vérification des horaires d’ouverture', () => {
    // 2026-07-10 : vendredi.
    const visit = {
      date: '2026-07-10',
      start: { time: '17:30', dayOffset: 0 },
      end: { time: '18:30', dayOffset: 0 },
    };

    it('signale une visite qui dépasse la fermeture, et suit la saisie', async () => {
      setup(makeStep({ openingHours: 'Mo-Su 10:00-18:00' }), undefined, { visit });
      expect(screen.getByTestId('opening-check').textContent).toContain(
        'La visite (17 h 30 → 18 h 30) dépasse la fermeture à 18 h.',
      );
      const field = screen.getByLabelText('Horaires d’ouverture') as HTMLInputElement;
      await fireEvent.input(field, { target: { value: 'Sa-Su 10:00-18:00' } });
      expect(screen.getByTestId('opening-check').textContent).toContain('Fermé ce jour-là.');
      await fireEvent.input(field, { target: { value: 'Mo-Su 10:00-20:00' } });
      expect(screen.queryByTestId('opening-check')).toBeNull();
    });

    it('signale une arrivée avant l’ouverture', () => {
      setup(makeStep({ openingHours: 'Mo-Su 18:00-23:00' }), undefined, { visit });
      expect(screen.getByTestId('opening-check').textContent).toContain(
        'Arrivée à 17 h 30, avant l’ouverture à 18 h.',
      );
    });

    it('format non compris : le dit, sans alerte', () => {
      setup(makeStep({ openingHours: 'Mo-Fr sunrise-sunset' }), undefined, { visit });
      expect(screen.getByTestId('opening-unknown').textContent).toContain(
        'Format non compris : horaires non vérifiés.',
      );
      expect(screen.queryByTestId('opening-check')).toBeNull();
    });

    it('sans visite planifiée (idée) : aucune vérification', () => {
      setup(makeStep({ openingHours: 'Sa-Su 10:00-18:00' }));
      expect(screen.queryByTestId('opening-check')).toBeNull();
    });
  });
});
