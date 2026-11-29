import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ExportMyMapsDialog from './ExportMyMapsDialog.svelte';

function setup(overrides: Record<string, unknown> = {}) {
  const props = {
    subtitle: 'Samedi 12 juillet · 7 lieux',
    fileName: 'voyage-2026-07-12.kml',
    withLegs: true,
    onExport: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    ...overrides,
  };
  render(ExportMyMapsDialog, { props });
  return props;
}

describe('ExportMyMapsDialog', () => {
  it('fenêtre d’export : options cochées par défaut sauf la numérotation, nom du fichier', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Exporter vers Google My Maps' })).toBeTruthy();
    expect(screen.getByText('Samedi 12 juillet · 7 lieux')).toBeTruthy();
    const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
    expect(box(/Tracés des trajets/).checked).toBe(true);
    expect(box(/Description détaillée/).checked).toBe(true);
    expect(box(/Couleur selon la catégorie/).checked).toBe(true);
    expect(box(/Numéroter/).checked).toBe(false);
    expect(screen.getByText('voyage-2026-07-12.kml')).toBeTruthy();
  });

  it('« Télécharger le KML » transmet les options choisies', async () => {
    const props = setup();
    await fireEvent.click(screen.getByRole('checkbox', { name: /Numéroter/ }));
    await fireEvent.click(screen.getByRole('checkbox', { name: /Tracés des trajets/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Télécharger le KML' }));
    await waitFor(() => expect(props.onExport).toHaveBeenCalled());
    expect(props.onExport).toHaveBeenCalledWith({
      legs: false,
      details: true,
      colors: true,
      numbered: true,
    });
  });

  it('idées : pas d’option de trajets', () => {
    setup({ withLegs: false });
    expect(screen.queryByRole('checkbox', { name: /Tracés des trajets/ })).toBeNull();
  });
});
