import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Tabs from './Tabs.svelte';

const TABS = [
  { id: 'a', label: 'Présentation' },
  { id: 'b', label: 'Histoire' },
  { id: 'c', label: 'Météo', error: true },
];

describe('Tabs', () => {
  it('liste d’onglets étiquetée, onglet actif sélectionné et seul atteignable au clavier', () => {
    render(Tabs, { props: { tabs: TABS, active: 'b', label: 'Rubriques', idPrefix: 'x' } });
    expect(screen.getByRole('tablist', { name: 'Rubriques' })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    expect(tabs[1]!.id).toBe('x-tab-b');
    expect(tabs[1]!.getAttribute('aria-controls')).toBe('x-panel-b');
  });

  it('clic : onglet choisi transmis', async () => {
    const onChange = vi.fn();
    render(Tabs, { props: { tabs: TABS, active: 'a', label: 'R', idPrefix: 'x', onChange } });
    await fireEvent.click(screen.getByRole('tab', { name: 'Histoire' }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('flèches, Début et Fin : onglet voisin choisi et focalisé (en boucle)', async () => {
    const onChange = vi.fn();
    render(Tabs, { props: { tabs: TABS, active: 'a', label: 'R', idPrefix: 'x', onChange } });
    const first = screen.getByRole('tab', { name: 'Présentation' });
    await fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('c');
    await fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('b');
    expect(document.activeElement?.id).toBe('x-tab-b');
    await fireEvent.keyDown(first, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('c');
    await fireEvent.keyDown(first, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('a');
  });

  it('onglet en erreur : pastille annoncée', () => {
    render(Tabs, { props: { tabs: TABS, active: 'a', label: 'R', idPrefix: 'x' } });
    expect(screen.getByRole('tab', { name: /Météo/ }).textContent).toContain('Météo');
    expect(screen.getByLabelText('contient une erreur')).toBeTruthy();
  });
});
