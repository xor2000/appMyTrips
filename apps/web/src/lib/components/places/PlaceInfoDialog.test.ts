import type { PlaceAbout } from '@mytrips/core';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { PlaceInfoSubject } from '#lib/places/info.ts';
import type { PlaceForecast } from '#lib/weather/openMeteo.ts';
import PlaceInfoDialog from './PlaceInfoDialog.svelte';

const subject = (overrides: Partial<PlaceInfoSubject> = {}): PlaceInfoSubject => ({
  name: 'Basilique de Fourvière',
  type: 'monument',
  category: 'Monument · J2',
  address: '8 place de Fourvière, Lyon',
  lat: 45.7623,
  lng: 4.8225,
  notes: 'Monter en funiculaire',
  openingHours: null,
  website: null,
  phone: null,
  bookingRef: null,
  bookingUrl: null,
  durationMin: null,
  photoUrl: null,
  visit: null,
  weatherDate: '2026-04-14',
  about: { ref: 'Q123', osm: 'N42' },
  ...overrides,
});

const ABOUT: PlaceAbout = {
  wikidata: 'Q123',
  summary: {
    title: 'Basilique de Fourvière',
    extract: 'La basilique domine Lyon depuis la colline.',
    thumbnail: null,
    url: 'https://fr.wikipedia.org/wiki/Basilique_de_Fourvi%C3%A8re',
  },
  facts: {
    inception: '1872',
    opened: '1896',
    architects: ['Pierre Bossan'],
    styles: ['Néo-byzantin'],
    heritage: ['Patrimoine mondial'],
  },
  nearby: [{ title: 'Tour métallique', distanceM: 210, url: 'https://fr.wikipedia.org/wiki/T' }],
  description: 'basilique à Lyon',
  website: 'https://www.fourviere.org',
  photos: [
    {
      title: 'File:Nef.jpg',
      thumbUrl: 'https://upload.wikimedia.org/thumb/Nef.jpg',
      url: 'https://upload.wikimedia.org/Nef.jpg',
      zoomUrl: 'https://upload.wikimedia.org/thumb/Nef-1280.jpg',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Nef.jpg',
      author: 'Anne',
      license: 'CC BY-SA 4.0',
    },
  ],
  practical: {
    openingHours: 'Mo-Su 07:00-19:00',
    phone: '+33 4 78 25 13 01',
    website: null,
    fee: 'free',
    charge: null,
    wheelchair: 'limited',
    reservation: null,
  },
  guide: { title: 'Lyon', url: 'https://fr.wikivoyage.org/wiki/Lyon' },
};

const EMPTY_ABOUT: PlaceAbout = {
  wikidata: null,
  summary: null,
  facts: null,
  nearby: [],
  description: null,
  website: null,
  photos: [],
  practical: null,
  guide: null,
};

const FORECAST: PlaceForecast = {
  days: [
    { date: '2026-04-13', code: 3, label: 'Couvert', tMax: 15, tMin: 7, rainChance: 20 },
    { date: '2026-04-14', code: 0, label: 'Ensoleillé', tMax: 17, tMin: 9, rainChance: 10 },
    { date: '2026-04-15', code: 61, label: 'Pluie', tMax: 12, tMin: 8, rainChance: 90 },
  ],
  aqi: 22,
  aqiLabel: 'correcte',
};

function open(
  s: PlaceInfoSubject = subject(),
  about: PlaceAbout | Error = ABOUT,
  forecast: PlaceForecast | null = FORECAST,
) {
  const props = {
    subject: s,
    loadAbout: vi.fn(() =>
      about instanceof Error ? Promise.reject(about) : Promise.resolve(about),
    ),
    loadForecast: vi.fn().mockResolvedValue(forecast),
    onCenter: vi.fn(),
    onClose: vi.fn(),
  };
  render(PlaceInfoDialog, { props });
  return props;
}

const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent?.trim());
const showTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

describe('PlaceInfoDialog (fiche « Informations »)', () => {
  it('fenêtre nommée par le lieu ; recherche faite une fois ; cinq onglets quand tout est connu', async () => {
    const props = open();
    expect(screen.getByRole('dialog', { name: 'Basilique de Fourvière' })).toBeTruthy();
    expect(await screen.findByText('Basilique à Lyon')).toBeTruthy();
    expect(props.loadAbout).toHaveBeenCalledTimes(1);
    expect(props.loadAbout).toHaveBeenCalledWith({ ref: 'Q123', osm: 'N42' });
    expect(props.loadForecast).toHaveBeenCalledWith(45.7623, 4.8225);
    await vi.waitFor(() =>
      expect(tabNames()).toEqual([
        'Présentation',
        'Histoire',
        'Photos',
        'Infos pratiques',
        'Météo',
      ]),
    );
  });

  it('Présentation : description, notes, particularités, site officiel, localisation', async () => {
    const props = open();
    await screen.findByText('Basilique à Lyon');
    expect(screen.getByText('Monter en funiculaire')).toBeTruthy();
    const pres = screen.getByRole('tabpanel', { name: 'Présentation' });
    expect(within(pres).getByText('Patrimoine mondial')).toBeTruthy();
    expect(within(pres).getByText('Néo-byzantin')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Site officiel/ }).getAttribute('href')).toBe(
      'https://www.fourviere.org',
    );
    expect(screen.getByText('8 place de Fourvière, Lyon')).toBeTruthy();
    expect(screen.getByText('45.762300, 4.822500')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Centrer sur la carte' }));
    expect(props.onCenter).toHaveBeenCalled();
  });

  it('Histoire : repères Wikidata, résumé Wikipédia avec son lien, articles proches', async () => {
    open();
    await screen.findByText('Basilique à Lyon');
    await showTab('Histoire');
    const panel = screen.getByRole('tabpanel', { name: 'Histoire' });
    expect(within(panel).getByText('1872')).toBeTruthy();
    expect(within(panel).getByText('Pierre Bossan')).toBeTruthy();
    expect(within(panel).getByText('La basilique domine Lyon depuis la colline.')).toBeTruthy();
    expect(
      within(panel)
        .getByRole('link', { name: /Lire l’article sur Wikipédia/ })
        .getAttribute('href'),
    ).toBe('https://fr.wikipedia.org/wiki/Basilique_de_Fourvi%C3%A8re');
    expect(within(panel).getByRole('link', { name: 'Tour métallique' })).toBeTruthy();
    expect(within(panel).getByText('210 m')).toBeTruthy();
  });

  it('Photos : votre photo d’abord, images Commons créditées, agrandies au clic', async () => {
    open(subject({ photoUrl: '/api/photo/1' }));
    await screen.findByText('Basilique à Lyon');
    await showTab('Photos');
    const panel = screen.getByRole('tabpanel', { name: 'Photos' });
    const figures = within(panel).getAllByRole('figure');
    expect(figures[0]!.textContent).toContain('Votre photo');
    expect(figures[1]!.textContent).toContain('Anne · CC BY-SA 4.0');
    expect(within(figures[1]!).getByRole('link', { name: /Anne/ }).getAttribute('href')).toBe(
      'https://commons.wikimedia.org/wiki/File:Nef.jpg',
    );
    await fireEvent.click(within(figures[1]!).getByRole('button', { name: /Agrandir/ }));
    const zoom = screen.getByTestId('photo-zoom');
    // Grande vignette, jamais l'original (souvent plusieurs Mo).
    expect(zoom.querySelector('img')?.getAttribute('src')).toBe(
      'https://upload.wikimedia.org/thumb/Nef-1280.jpg',
    );
    await fireEvent.click(within(zoom).getByRole('button', { name: 'Fermer la photo' }));
    expect(screen.queryByTestId('photo-zoom')).toBeNull();
    // Échap ferme la photo seule, même focus ailleurs.
    await fireEvent.click(within(figures[1]!).getByRole('button', { name: /Agrandir/ }));
    (document.activeElement as HTMLElement | null)?.blur();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('photo-zoom')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Basilique de Fourvière' })).toBeTruthy();
  });

  it('Infos pratiques : horaires de la semaine et visite, téléphone, tarif, accessibilité, guide', async () => {
    open(
      subject({
        openingHours: 'Mo off; Tu-Su 09:00-18:00',
        bookingRef: 'AB12',
        durationMin: 90,
        visit: {
          date: '2026-04-13',
          start: { time: '10:00', dayOffset: 0 },
          end: { time: '11:30', dayOffset: 0 },
        },
      }),
    );
    await screen.findByText('Basilique à Lyon');
    await showTab('Infos pratiques');
    const panel = screen.getByRole('tabpanel', { name: 'Infos pratiques' });
    // Horaires saisis dans le lieu prioritaires sur ceux d'OSM.
    expect(within(panel).getByText('Fermé le jour prévu')).toBeTruthy();
    const monday = within(panel).getByRole('row', { name: /Lundi/ });
    expect(monday.textContent).toContain('Fermé');
    expect(within(panel).getByRole('row', { name: /Mardi/ }).textContent).toContain('09:00–18:00');
    expect(
      within(panel).getByRole('link', { name: '+33 4 78 25 13 01' }).getAttribute('href'),
    ).toBe('tel:+33478251301');
    expect(within(panel).getByText('Entrée gratuite')).toBeTruthy();
    expect(within(panel).getByText('Accès partiel en fauteuil roulant')).toBeTruthy();
    expect(within(panel).getByText('N° AB12')).toBeTruthy();
    expect(within(panel).getByText('1 h 30')).toBeTruthy();
    expect(
      within(panel)
        .getByRole('link', { name: /Wikivoyage/ })
        .getAttribute('href'),
    ).toBe('https://fr.wikivoyage.org/wiki/Lyon');
  });

  it('Météo : jour de la visite mis en avant, jours suivants, qualité de l’air', async () => {
    open();
    await screen.findByText('Basilique à Lyon');
    await vi.waitFor(() => expect(tabNames()).toContain('Météo'));
    await showTab('Météo');
    const panel = screen.getByRole('tabpanel', { name: 'Météo' });
    const main = within(panel).getByTestId('weather-day');
    expect(main.textContent).toContain('Ensoleillé');
    expect(main.textContent).toContain('9° / 17°');
    expect(within(panel).getByText(/Air : correcte \(22\)/)).toBeTruthy();
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2);
  });

  it('jour prévu passé : prochains jours sans message « 16 jours à l’avance »', async () => {
    open(subject({ weatherDate: '2026-04-01' }));
    await vi.waitFor(() => expect(tabNames()).toContain('Météo'));
    await showTab('Météo');
    const panel = screen.getByRole('tabpanel', { name: 'Météo' });
    expect(within(panel).queryByText(/16 jours/)).toBeNull();
    expect(within(panel).getAllByRole('listitem')).toHaveLength(3);
  });

  it('plusieurs numéros de téléphone : appel du premier', async () => {
    open(
      subject(),
      { ...ABOUT, practical: { ...ABOUT.practical!, phone: '+33 1 02;+33 1 03' } },
      null,
    );
    await screen.findByText('Basilique à Lyon');
    await showTab('Infos pratiques');
    expect(screen.getByRole('link', { name: '+33 1 02;+33 1 03' }).getAttribute('href')).toBe(
      'tel:+33102',
    );
  });

  it('rien d’inventé : sans données en ligne, seuls les onglets utiles', async () => {
    open(subject({ notes: '' }), EMPTY_ABOUT, null);
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(tabNames()).toEqual(['Présentation']);
    expect(screen.queryByRole('link', { name: /Site officiel/ })).toBeNull();
  });

  it('service en erreur : message, le reste de la fiche reste affiché', async () => {
    open(subject(), new Error('502'), null);
    expect(await screen.findByText(/Informations en ligne indisponibles/)).toBeTruthy();
    expect(screen.getByText('Monter en funiculaire')).toBeTruthy();
  });

  it('hors ligne (sans chargeur) : aucune recherche, fiche du voyage seule', () => {
    render(PlaceInfoDialog, {
      props: { subject: subject({ openingHours: 'Mo-Fr 09:00-12:00' }), onClose: vi.fn() },
    });
    expect(tabNames()).toEqual(['Présentation', 'Infos pratiques']);
  });

  it('Fermer : ferme la fiche', async () => {
    const props = open();
    await fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(props.onClose).toHaveBeenCalled();
  });
});
