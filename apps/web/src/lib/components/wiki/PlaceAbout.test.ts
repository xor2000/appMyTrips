import type { PlaceAbout as About } from '@mytrips/core';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import PlaceAbout from './PlaceAbout.svelte';

const ABOUT: About = {
  wikidata: 'Q123',
  summary: {
    title: 'Basilique de Fourvière',
    extract: 'Basilique qui domine Lyon.',
    thumbnail: 'https://upload.wikimedia.org/fourviere.jpg',
    url: 'https://fr.wikipedia.org/wiki/Basilique_de_Fourvi%C3%A8re',
  },
  facts: {
    inception: '1872',
    opened: '1896',
    architects: ['Pierre Bossan'],
    styles: ['Néo-byzantin', 'Néogothique'],
    heritage: ['Patrimoine mondial'],
  },
  nearby: [
    {
      title: 'Théâtres romains de Fourvière',
      distanceM: 95,
      url: 'https://fr.wikipedia.org/wiki/Th%C3%A9%C3%A2tres_romains_de_Fourvi%C3%A8re',
    },
    { title: 'Tour métallique', distanceM: 1200, url: 'https://fr.wikipedia.org/wiki/Tour' },
  ],
  description: null,
  website: null,
  photos: [],
  practical: null,
  guide: null,
  history: null,
};

describe('PlaceAbout', () => {
  it('résumé, classements, faits, lieux proches, lien et crédit', async () => {
    render(PlaceAbout, { props: { name: 'Fourvière', load: vi.fn().mockResolvedValue(ABOUT) } });
    expect(await screen.findByText('Basilique qui domine Lyon.')).toBeTruthy();
    expect(screen.getByText('Patrimoine mondial')).toBeTruthy();
    const facts = screen.getByTestId('place-facts');
    expect(facts.textContent).toMatch(/Construction\s*1872/);
    expect(facts.textContent).toMatch(/Ouverture\s*1896/);
    expect(facts.textContent).toMatch(/Architecte\s*Pierre Bossan/);
    expect(facts.textContent).toMatch(/Style\s*Néo-byzantin, néogothique/);
    const near = screen.getByRole('link', { name: /Théâtres romains de Fourvière/ });
    expect(near.getAttribute('href')).toBe(ABOUT.nearby[0]!.url);
    expect(near.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/95 m/)).toBeTruthy();
    expect(screen.getByText(/1,2 km/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Lire sur Wikipédia' }).getAttribute('href')).toBe(
      ABOUT.summary!.url,
    );
    expect(screen.getByText(/CC BY-SA/)).toBeTruthy();
  });

  it('chargement, puis rien de connu', async () => {
    render(PlaceAbout, {
      props: {
        name: 'Boulangerie',
        load: vi.fn().mockResolvedValue({ wikidata: null, summary: null, facts: null, nearby: [] }),
      },
    });
    expect(screen.getByText('Chargement…')).toBeTruthy();
    expect(await screen.findByText('Aucune information trouvée sur Wikipédia.')).toBeTruthy();
  });

  it('erreur du service', async () => {
    render(PlaceAbout, { props: { name: 'X', load: vi.fn().mockRejectedValue(new Error('502')) } });
    expect(await screen.findByText('Informations indisponibles pour le moment.')).toBeTruthy();
  });

  it('texte externe affiché comme du texte (jamais interprété)', async () => {
    const evil = {
      ...ABOUT,
      summary: { ...ABOUT.summary!, extract: '<img src=x onerror=alert(1)>' },
    };
    render(PlaceAbout, { props: { name: 'X', load: vi.fn().mockResolvedValue(evil) } });
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
  });
});
