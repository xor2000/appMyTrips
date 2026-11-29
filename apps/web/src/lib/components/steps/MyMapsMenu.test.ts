import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import MyMapsMenu from './MyMapsMenu.svelte';

describe('MyMapsMenu', () => {
  it('un seul bouton « Google My Maps » qui ouvre le menu importer / exporter', async () => {
    const onImport = vi.fn();
    const onExport = vi.fn();
    render(MyMapsMenu, { props: { onImport, onExport } });
    const button = screen.getByRole('button', { name: 'Google My Maps' });
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(screen.queryByRole('menu')).toBeNull();
    await fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent?.trim());
    expect(items).toEqual(['Importer depuis Google My Maps…', 'Exporter vers Google My Maps…']);
    await fireEvent.click(screen.getByRole('menuitem', { name: /Exporter/ }));
    expect(onExport).toHaveBeenCalled();
    expect(onImport).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('sans import (lecture seule) : seulement « Exporter »', async () => {
    render(MyMapsMenu, { props: { onExport: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: 'Google My Maps' }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  });
});
