import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import BasemapPicker from './BasemapPicker.svelte';

const button = () => screen.getByRole('button', { name: 'Fond de carte' });

async function open(value: 'plan' | 'topo' | 'satellite' = 'plan') {
  const onSelect = vi.fn();
  const onHikingChange = vi.fn();
  render(BasemapPicker, { props: { value, onSelect, hiking: false, onHikingChange } });
  await fireEvent.click(button());
  return {
    onSelect,
    onHikingChange,
    menu: screen.getByRole('menu', { name: 'Choix du fond de carte' }),
  };
}

describe('BasemapPicker', () => {
  it('fermé par défaut : un bouton « Fond de carte » qui annonce un menu', () => {
    render(BasemapPicker, {
      props: { value: 'plan', onSelect: vi.fn(), hiking: false, onHikingChange: vi.fn() },
    });
    expect(button().getAttribute('aria-haspopup')).toBe('menu');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('s’ouvre au clic : Plan, Plan OSM France, Topo et Satellite, le fond courant coché et focalisé', async () => {
    await open('topo');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Plan',
      'Plan OSM France',
      'Topo',
      'Satellite',
    ]);
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
    expect(document.activeElement).toBe(items[2]);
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

  it('calque « Sentiers de randonnée » : case à cocher sous les fonds, menu laissé ouvert', async () => {
    const { onHikingChange, onSelect } = await open('topo');
    const box = screen.getByRole('menuitemcheckbox', { name: 'Sentiers de randonnée' });
    expect(box.getAttribute('aria-checked')).toBe('false');
    await fireEvent.click(box);
    expect(onHikingChange).toHaveBeenCalledWith(true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('calque affiché : case cochée, un clic le retire', async () => {
    const onHikingChange = vi.fn();
    render(BasemapPicker, {
      props: { value: 'plan', onSelect: vi.fn(), hiking: true, onHikingChange },
    });
    await fireEvent.click(button());
    const box = screen.getByRole('menuitemcheckbox', { name: 'Sentiers de randonnée' });
    expect(box.getAttribute('aria-checked')).toBe('true');
    await fireEvent.click(box);
    expect(onHikingChange).toHaveBeenCalledWith(false);
  });

  it('clavier : flèches pour parcourir, Échap pour fermer', async () => {
    const { menu } = await open('plan');
    const items = screen.getAllByRole('menuitemradio');
    await fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    await fireEvent.keyDown(menu, { key: 'ArrowUp' });
    await fireEvent.keyDown(menu, { key: 'ArrowUp' });
    // Le calque des sentiers ferme la liste.
    expect(document.activeElement).toBe(
      screen.getByRole('menuitemcheckbox', { name: 'Sentiers de randonnée' }),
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
