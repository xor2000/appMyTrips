import type { Place } from '@mytrips/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import NewPlaceDialog from './NewPlaceDialog.svelte';

const pointPlace: Place = {
  name: 'Point sur la carte',
  address: null,
  lat: 45.9,
  lng: 6.12,
  type: 'other',
  osmRef: null,
};

function setup(overrides: Record<string, unknown> = {}) {
  const props = {
    locate: vi.fn().mockResolvedValue(pointPlace),
    onPickOnMap: vi.fn().mockResolvedValue({ lat: 45.9, lng: 6.12 }),
    onChoose: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(NewPlaceDialog, { props });
  return props;
}

const mapButton = () => screen.getByRole('button', { name: 'Choisir sur la carte' });

describe('NewPlaceDialog', () => {
  it('plus de recherche ni d’onglets : bouton « Choisir sur la carte » et coordonnées', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Ajouter un lieu' })).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Rechercher')).toBeNull();
    expect(mapButton()).toBeTruthy();
    expect(screen.getByLabelText('Latitude')).toBeTruthy();
    expect(screen.getByLabelText('Longitude')).toBeTruthy();
    expect(document.activeElement).toBe(mapButton());
  });

  it('coordonnées : le point est situé (géocodage inverse) puis transmis', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Latitude'), { target: { value: '45.9, 6.12' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Utiliser ce point' }));
    await waitFor(() => expect(props.onChoose).toHaveBeenCalledWith(pointPlace));
    expect(props.locate).toHaveBeenCalledWith({ lat: 45.9, lng: 6.12 });
  });

  it('coordonnées invalides : message, rien n’est transmis', async () => {
    const props = setup();
    await fireEvent.input(screen.getByLabelText('Latitude'), { target: { value: '95' } });
    await fireEvent.input(screen.getByLabelText('Longitude'), { target: { value: '2' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Utiliser ce point' }));
    expect(screen.getByRole('alert').textContent).toMatch(/latitude/i);
    expect(props.locate).not.toHaveBeenCalled();
    expect(props.onChoose).not.toHaveBeenCalled();
  });

  it('« Choisir sur la carte » lance aussitôt le choix (fenêtre masquée), puis situe et transmet le point', async () => {
    let answer: (p: { lat: number; lng: number } | null) => void = () => {};
    const props = setup({
      onPickOnMap: vi.fn(() => new Promise((resolve) => (answer = resolve))),
    });
    await fireEvent.click(mapButton());
    expect(props.onPickOnMap).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Ajouter un lieu' })).toBeNull(),
    );
    answer({ lat: 45.9, lng: 6.12 });
    await waitFor(() => expect(props.onChoose).toHaveBeenCalledWith(pointPlace));
    expect(props.locate).toHaveBeenCalledWith({ lat: 45.9, lng: 6.12 });
  });

  it('choix sur la carte abandonné : la fenêtre revient, rien n’est transmis', async () => {
    const props = setup({ onPickOnMap: vi.fn().mockResolvedValue(null) });
    await fireEvent.click(mapButton());
    await waitFor(() => expect(props.onPickOnMap).toHaveBeenCalled());
    expect(await screen.findByRole('dialog', { name: 'Ajouter un lieu' })).toBeTruthy();
    expect(props.onChoose).not.toHaveBeenCalled();
  });

  it('fenêtre fermée pendant la recherche du point : la réponse tardive est ignorée', async () => {
    let answer: (place: Place) => void = () => {};
    const locate = vi.fn(() => new Promise<Place>((resolve) => (answer = resolve)));
    const onChoose = vi.fn();
    const view = render(NewPlaceDialog, {
      props: { locate, onChoose, onClose: vi.fn() },
    });
    await fireEvent.input(screen.getByLabelText('Latitude'), { target: { value: '45.9, 6.12' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Utiliser ce point' }));
    expect(locate).toHaveBeenCalled();
    view.unmount();
    answer(pointPlace);
    await Promise.resolve();
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('sans carte (plein écran) : coordonnées seules, focus sur la latitude', () => {
    setup({ onPickOnMap: undefined });
    expect(screen.queryByRole('button', { name: 'Choisir sur la carte' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Latitude'));
  });
});
