import { fireEvent, render, screen } from '@testing-library/svelte';
import { ZONE_OPACITY_DEFAULT } from '@mytrips/core';
import { describe, expect, it, vi } from 'vitest';
import { makeZone } from '#lib/test/fixtures.ts';
import ZoneDialog from './ZoneDialog.svelte';

const checked = (name: string) => (screen.getByRole('radio', { name }) as HTMLInputElement).checked;

describe('ZoneDialog', () => {
  it('création : titre, description, 8 couleurs (la première par défaut), opacité par défaut', async () => {
    const onSave = vi.fn(async () => {});
    render(ZoneDialog, { props: { onSave, onClose: vi.fn() } });
    expect(screen.getByRole('dialog', { name: 'Nouvelle zone' })).toBeTruthy();
    const colors = screen.getByRole('group', { name: 'Couleur' });
    expect(colors.querySelectorAll('input[type="radio"]')).toHaveLength(8);
    expect(checked('Sarcelle')).toBe(true);
    const opacity = screen.getByLabelText(/Opacité du remplissage/) as HTMLInputElement;
    expect(Number(opacity.value)).toBe(Math.round(ZONE_OPACITY_DEFAULT * 100));
    expect(screen.getByText(`${Math.round(ZONE_OPACITY_DEFAULT * 100)} %`)).toBeTruthy();

    await fireEvent.input(screen.getByLabelText('Titre'), { target: { value: '  Éviter  ' } });
    await fireEvent.input(screen.getByLabelText('Description'), {
      target: { value: 'Travaux' },
    });
    await fireEvent.click(screen.getByRole('radio', { name: 'Rose' }));
    await fireEvent.input(opacity, { target: { value: '60' } });
    expect(screen.getByText('60 %')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Éviter',
      description: 'Travaux',
      color: 3,
      opacity: 0.6,
    });
  });

  it('un titre est obligatoire', async () => {
    const onSave = vi.fn(async () => {});
    render(ZoneDialog, { props: { onSave, onClose: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('titre');
  });

  it('modification : valeurs de la zone, « Enregistrer »', async () => {
    const onSave = vi.fn(async () => {});
    render(ZoneDialog, {
      props: { zone: makeZone({ color: 5, opacity: 0.2 }), onSave, onClose: vi.fn() },
    });
    expect(screen.getByRole('dialog', { name: 'Modifier la zone' })).toBeTruthy();
    expect((screen.getByLabelText('Titre') as HTMLInputElement).value).toBe('Éviter');
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toBe(
      'Travaux sur la place',
    );
    expect(checked('Vert')).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Éviter',
      description: 'Travaux sur la place',
      color: 5,
      opacity: 0.2,
    });
  });

  it('erreur de l’enregistrement affichée, fenêtre gardée', async () => {
    const onSave = vi.fn(async () => {
      throw new Error('Hors ligne');
    });
    const onClose = vi.fn();
    render(ZoneDialog, { props: { zone: makeZone(), onSave, onClose } });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Hors ligne');
    expect(onClose).not.toHaveBeenCalled();
  });
});
