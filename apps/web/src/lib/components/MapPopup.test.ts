import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { MapPopupContent } from '#lib/map/popups.ts';
import MapPopup from './MapPopup.svelte';

function content(overrides: Partial<MapPopupContent> = {}): MapPopupContent {
  return {
    kind: 'step',
    category: 'Musée · J1',
    color: '--type-museum',
    title: 'Musée du Louvre',
    notes: 'Billet coupe-file',
    meta: [],
    chip: null,
    actions: [],
    ...overrides,
  };
}

describe('MapPopup', () => {
  it('comme la référence : catégorie, nom en titre, notes ; data-testid selon le type', () => {
    render(MapPopup, { props: { content: content() } });
    expect(screen.getByTestId('step-popup')).toBeTruthy();
    expect(screen.getByText('Musée · J1')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 4, name: 'Musée du Louvre' })).toBeTruthy();
    expect(screen.getByText('Billet coupe-file')).toBeTruthy();
  });

  it('photo du lieu en tête de la popup', () => {
    render(MapPopup, { props: { content: content({ photo: '/api/photo/p1' }) } });
    const img = screen.getByRole('img', { name: 'Musée du Louvre' });
    expect(img.getAttribute('src')).toBe('/api/photo/p1');
  });

  it('météo et qualité de l’air chargées à l’ouverture', async () => {
    const weather = vi.fn().mockResolvedValue({
      date: '2026-11-30',
      label: 'Pluie',
      tMax: 10,
      tMin: 2,
      rainChance: 80,
      aqi: 32,
      aqiLabel: 'correcte',
    });
    render(MapPopup, { props: { content: content({ weather }) } });
    expect(await screen.findByText('Pluie · 2° / 10° · pluie 80 %')).toBeTruthy();
    expect(screen.getByText('Air : correcte (32)')).toBeTruthy();
    expect(weather).toHaveBeenCalledTimes(1);
  });

  it('adresse sous le nom, avant les notes (comme la popup du clic droit)', () => {
    const { container } = render(MapPopup, {
      props: { content: content({ icon: 'museum', address: 'Rue de Rivoli, 75001 Paris' }) },
    });
    const address = screen.getByText('Rue de Rivoli, 75001 Paris');
    const notes = screen.getByText('Billet coupe-file');
    expect(address.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('.head .type-icon svg')).toBeTruthy();
  });

  it('sans notes ni infos : ni paragraphe ni ligne d’infos', () => {
    const { container } = render(MapPopup, { props: { content: content({ notes: '' }) } });
    expect(container.querySelector('.notes')).toBeNull();
    expect(container.querySelector('.meta')).toBeNull();
  });

  it('infos séparées par « · » et pastille (cochée pour « Déjà ajouté »)', () => {
    const { container } = render(MapPopup, {
      props: {
        content: content({
          kind: 'leg',
          meta: ['12 km', '25 min'],
          chip: { label: 'estimé', check: false },
        }),
      },
    });
    expect(screen.getByTestId('leg-popup')).toBeTruthy();
    expect(container.querySelector('.meta')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '12 km · 25 min estimé',
    );
    render(MapPopup, {
      props: { content: content({ kind: 'poi', chip: { label: 'Déjà ajouté', check: true } }) },
    });
    const chip = screen.getByText('Déjà ajouté');
    expect(chip.closest('.chip')?.querySelector('svg')).toBeTruthy();
  });

  it('actions : boutons dans l’ordre, style selon le ton (plein, discret, danger, doux)', async () => {
    const add = vi.fn();
    const ideas = vi.fn();
    render(MapPopup, {
      props: {
        content: content({
          kind: 'poi',
          actions: [
            { label: 'Ajouter…', icon: 'plus', tone: 'primary', run: add },
            { label: 'Aux idées', icon: 'ideas', run: ideas },
            { label: 'Informations', icon: 'info', tone: 'soft', run: vi.fn() },
          ],
        }),
      },
    });
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Ajouter…',
      'Aux idées',
      'Informations',
    ]);
    expect(buttons[0]!.classList.contains('btn-primary')).toBe(true);
    expect(buttons[1]!.classList.contains('btn-ghost')).toBe(true);
    expect(buttons[2]!.classList.contains('btn-soft')).toBe(true);
    await fireEvent.click(buttons[1]!);
    expect(ideas).toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it('lieu (étape, hébergement, lieu découvert) : actions en tuiles ; trajet et zone : en ligne', () => {
    const actions = [
      { label: 'Modifier', icon: 'edit' as const, run: vi.fn() },
      { label: 'Supprimer', icon: 'trash' as const, tone: 'danger' as const, run: vi.fn() },
    ];
    const { container, unmount } = render(MapPopup, {
      props: { content: content({ kind: 'stay', actions }) },
    });
    expect(container.querySelector('.actions.tiles')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Supprimer' }).classList).toContain(
      'btn-danger-ghost',
    );
    unmount();
    const zone = render(MapPopup, { props: { content: content({ kind: 'zone', actions }) } });
    expect(zone.container.querySelector('.actions.tiles')).toBeNull();
    expect(zone.container.querySelector('.actions')).toBeTruthy();
  });

  it('lieu découvert : icône du type à gauche du nom, source en petit sous l’adresse', () => {
    const { container } = render(MapPopup, {
      props: {
        content: content({
          kind: 'poi',
          category: 'Musée',
          icon: 'museum',
          source: 'Geoapify · OpenStreetMap',
          notes: '107 Rue de Rivoli, Paris',
        }),
      },
    });
    // Icône du type dans une tuile, à gauche de la catégorie et du nom (en colonne).
    screen.getByRole('heading', { level: 4, name: 'Musée du Louvre' });
    expect(container.querySelector('.head > .type-icon svg')).toBeTruthy();
    expect(container.querySelector('.head .titles .cat')?.textContent?.trim()).toBe('Musée');
    const source = container.querySelector('.source');
    expect(source?.textContent?.trim()).toBe('Geoapify · OpenStreetMap');
    // Sous l'adresse.
    expect(container.querySelector('.notes')?.nextElementSibling).toBe(source);
  });

  it('sans icône ni source (étape, trajet) : rien de plus', () => {
    const { container } = render(MapPopup, { props: { content: content() } });
    expect(container.querySelector('.type-icon')).toBeNull();
    expect(container.querySelector('.source')).toBeNull();
  });
});
