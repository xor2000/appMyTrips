import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import BasemapPicker from './BasemapPicker.svelte';

const button = () => screen.getByRole('button', { name: 'Fond de carte' });

async function open(value: 'plan' | 'topo' | 'satellite' = 'plan') {
  const onSelect = vi.fn();
  const onOverlayChange = vi.fn();
  render(BasemapPicker, { props: { value, onSelect, overlays: [], onOverlayChange } });
  await fireEvent.click(button());
  return {
    onSelect,
    onOverlayChange,
    menu: screen.getByRole('menu', { name: 'Choix du fond de carte' }),
  };
}

describe('BasemapPicker', () => {
  it('fermé par défaut : un bouton « Fond de carte » qui annonce un menu', () => {
    render(BasemapPicker, {
      props: { value: 'plan', onSelect: vi.fn(), overlays: [], onOverlayChange: vi.fn() },
    });
    expect(button().getAttribute('aria-haspopup')).toBe('menu');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('s’ouvre au clic : fonds avec IGN et CyclOSM, le fond courant coché et focalisé', async () => {
    await open('topo');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Plan',
      'Plan OSM France',
      'CyclOSM',
      'Topo',
      'Plan IGN (France)',
      'Photos aériennes IGN',
      'Satellite',
    ]);
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
      'false',
      'false',
    ]);
    expect(document.activeElement).toBe(items[3]);
  });

  it('choisir un fond : onSelect, menu fermé, focus rendu au bouton', async () => {
    const { onSelect } = await open('plan');
    await fireEvent.click(screen.getByRole('menuitemradio', { name: 'Satellite' }));
    expect(onSelect).toHaveBeenCalledWith('satellite');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('choisir le fond courant ne fait que fermer le menu', async () => {
    const { onSelect } = await open('plan');
    await fireEvent.click(screen.getByRole('menuitemradio', { name: 'Plan' }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('calques groupés (Activités, Feux de forêt, Météo), cases à cocher, menu laissé ouvert', async () => {
    const { onOverlayChange, onSelect } = await open('topo');
    expect(screen.getAllByRole('menuitemcheckbox').map((i) => i.textContent?.trim())).toEqual([
      'Sentiers de randonnée',
      'Véloroutes',
      'VTT',
      'Pistes de ski',
      'Feux actifs (satellite)',
      'Danger d’incendie (Europe)',
      'Radar de pluie',
    ]);
    expect(screen.getByText('Feux de forêt')).toBeTruthy();
    const box = screen.getByRole('menuitemcheckbox', { name: 'Sentiers de randonnée' });
    expect(box.getAttribute('aria-checked')).toBe('false');
    await fireEvent.click(box);
    expect(onOverlayChange).toHaveBeenCalledWith('hiking', true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('sections nommées : « Fond » (choix unique) puis un groupe par thème de calques', async () => {
    await open('plan');
    const names = ['Fond', 'Activités', 'Feux de forêt', 'Météo'];
    for (const name of names) expect(screen.getByRole('group', { name })).toBeTruthy();
    const fonds = within(screen.getByRole('group', { name: 'Fond' }));
    expect(fonds.getAllByRole('menuitemradio')).toHaveLength(7);
    expect(fonds.queryAllByRole('menuitemcheckbox')).toHaveLength(0);
    const meteo = within(screen.getByRole('group', { name: 'Météo' }));
    expect(meteo.getAllByRole('menuitemcheckbox').map((i) => i.textContent?.trim())).toEqual([
      'Radar de pluie',
    ]);
  });

  it('calque affiché : case cochée, un clic le retire', async () => {
    const onOverlayChange = vi.fn();
    render(BasemapPicker, {
      props: { value: 'plan', onSelect: vi.fn(), overlays: ['fires'], onOverlayChange },
    });
    await fireEvent.click(button());
    const box = screen.getByRole('menuitemcheckbox', { name: 'Feux actifs (satellite)' });
    expect(box.getAttribute('aria-checked')).toBe('true');
    await fireEvent.click(box);
    expect(onOverlayChange).toHaveBeenCalledWith('fires', false);
  });

  it('clavier : flèches pour parcourir, Échap pour fermer', async () => {
    const { menu } = await open('plan');
    const items = screen.getAllByRole('menuitemradio');
    await fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    await fireEvent.keyDown(menu, { key: 'ArrowUp' });
    await fireEvent.keyDown(menu, { key: 'ArrowUp' });
    // Le dernier calque ferme la liste.
    expect(document.activeElement).toBe(
      screen.getByRole('menuitemcheckbox', { name: 'Radar de pluie' }),
    );
    await fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('un clic hors du menu le ferme ; un second clic sur le bouton aussi', async () => {
    await open();
    await fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    await fireEvent.click(button());
    expect(screen.getByRole('menu')).toBeTruthy();
    await fireEvent.click(button());
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
