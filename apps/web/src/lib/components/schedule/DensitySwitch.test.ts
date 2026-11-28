import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DensitySwitch from './DensitySwitch.svelte';

describe('DensitySwitch', () => {
  it('deux boutons « Normal » et « Compact », le choix courant enfoncé', () => {
    render(DensitySwitch, { props: { value: 'compact', onChange: vi.fn() } });
    const group = screen.getByRole('group', { name: 'Taille des lieux' });
    expect(group).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Normal' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.getByRole('button', { name: 'Compact' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('un clic transmet la taille choisie', async () => {
    const onChange = vi.fn();
    render(DensitySwitch, { props: { value: 'normal', onChange } });
    await fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    expect(onChange).toHaveBeenCalledWith('compact');
  });
});
