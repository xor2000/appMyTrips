import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ScheduledItem } from '@mytrips/core';
import { makeStep } from '#lib/test/fixtures.ts';
import StepCard from './StepCard.svelte';

function setup(overrides: Record<string, unknown> = {}) {
  const props = {
    step: makeStep(),
    label: '1',
    canEdit: true,
    highlighted: false,
    onEdit: vi.fn(),
    onContextMenu: vi.fn(),
    ...overrides,
  };
  render(StepCard, { props });
  return props;
}

describe('StepCard', () => {
  it('affiche le numéro, le nom, le type et la durée sur place', () => {
    setup();
    expect(screen.getByText('Musée du Louvre')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText(/Musée · 2 h sur place/)).toBeTruthy();
  });

  it('affiche un dossier comme tel (sans durée)', () => {
    setup({
      step: makeStep({ kind: 'group', type: null, name: 'Vieux-Port', lat: null, lng: null }),
    });
    expect(screen.getByText('Dossier')).toBeTruthy();
    expect(screen.queryByText(/sur place/)).toBeNull();
  });

  it('signale une heure fixe et une réservation', () => {
    setup({ step: makeStep({ fixedStart: '10:30', bookingRef: 'AB12' }) });
    expect(screen.getByText('10:30').closest('[title]')?.getAttribute('title')).toBe('Heure fixe');
    expect(screen.getByText('Résa AB12')).toBeTruthy();
  });

  it('affiche ses heures calculées', () => {
    setup({
      time: {
        key: 's1',
        kind: 'step',
        start: { time: '08:35', dayOffset: 0 },
        end: { time: '10:35', dayOffset: 0 },
        timezone: 'Europe/Paris',
        freeBeforeMin: 0,
        issues: [],
      },
    });
    expect(screen.getByText('08:35 → 10:35')).toBeTruthy();
  });

  it('met en avant l’heure de début, à droite de la carte', () => {
    setup({
      time: {
        key: 's1',
        kind: 'step',
        start: { time: '08:35', dayOffset: 0 },
        end: { time: '10:35', dayOffset: 0 },
        timezone: 'Europe/Paris',
        freeBeforeMin: 0,
        issues: [],
      },
    });
    expect(screen.getByTestId('step-start').textContent).toBe('08:35');
    // Pas d'horloge en variante normale.
    expect(screen.queryByTestId('clock-icon')).toBeNull();
  });

  it('signale un conflit (retard) et le temps libre avant une heure fixe', () => {
    setup({
      step: makeStep({ fixedStart: '10:30' }),
      time: {
        key: 's1',
        kind: 'step',
        start: { time: '10:30', dayOffset: 0 },
        end: { time: '12:30', dayOffset: 0 },
        timezone: 'Europe/Paris',
        freeBeforeMin: 75,
        issues: [{ kind: 'conflict', lateMin: 20 }],
      },
    });
    expect(screen.getByText('Conflit +20 min')).toBeTruthy();
    expect(screen.getByTestId('step-card').classList.contains('conflict')).toBe(true);
    // Pastille bien visible, avec une icône : « 1 h 15 de temps libre ».
    const free = screen.getByTestId('free-time');
    expect(free.textContent?.trim()).toBe('1 h 15 de temps libre');
    expect(free.querySelector('svg')).toBeTruthy();
  });

  it('pulsation du conflit : à son apparition seulement, pas à l’affichage d’une carte déjà en conflit', async () => {
    const time = (lateMin: number): ScheduledItem => ({
      key: 's1',
      kind: 'step',
      start: { time: '10:30', dayOffset: 0 },
      end: { time: '12:30', dayOffset: 0 },
      timezone: 'Europe/Paris',
      freeBeforeMin: 0,
      issues: lateMin > 0 ? [{ kind: 'conflict' as const, lateMin }] : [],
    });
    const base = {
      step: makeStep(),
      canEdit: true,
      highlighted: false,
      onEdit: vi.fn(),
      onContextMenu: vi.fn(),
    };
    // Déjà en conflit à l'affichage : liseré, sans pulsation.
    const first = render(StepCard, { props: { ...base, time: time(20) } });
    expect(first.getByTestId('step-card').classList.contains('pulse')).toBe(false);
    first.unmount();
    // Le conflit apparaît sur une carte affichée : pulsation.
    const { getByTestId, rerender } = render(StepCard, { props: { ...base, time: time(0) } });
    expect(getByTestId('step-card').classList.contains('pulse')).toBe(false);
    await rerender({ ...base, time: time(15) });
    expect(getByTestId('step-card').classList.contains('pulse')).toBe(true);
    // Conflit résolu : plus de pulsation.
    await rerender({ ...base, time: time(0) });
    expect(getByTestId('step-card').classList.contains('pulse')).toBe(false);
  });

  it('arrivée le lendemain : « +1 j »', () => {
    setup({
      time: {
        key: 's1',
        kind: 'step',
        start: { time: '01:00', dayOffset: 1 },
        end: { time: '01:30', dayOffset: 1 },
        timezone: 'America/New_York',
        freeBeforeMin: 0,
        issues: [],
      },
    });
    expect(screen.getByText('01:00 → 01:30 (+1 j)')).toBeTruthy();
  });

  it('randonnée GPX : pastilles de distance et de dénivelé', () => {
    setup({
      step: makeStep({
        type: 'hike',
        name: 'Tournette',
        gpx: {
          stats: {
            distanceM: 12_400,
            ascentM: 620,
            descentM: 20,
            minEle: 450,
            maxEle: 1070,
            isLoop: false,
            pointCount: 1200,
          },
          track: [
            [45.9, 6.13, 450],
            [45.95, 6.2, 1070],
          ],
        },
      }),
    });
    expect(screen.getByText('GPX 12,4 km')).toBeTruthy();
    expect(screen.getByText('D+ 620 m')).toBeTruthy();
  });

  it('ouvre l’éditeur au clic sur la carte', async () => {
    const props = setup();
    await fireEvent.click(screen.getByRole('button', { name: /Musée du Louvre Musée/ }));
    expect(props.onEdit).toHaveBeenCalledWith(props.step);
  });

  it('plus d’actions au survol : ni monter, ni descendre, ni supprimer', () => {
    setup();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Monter|Descendre|Supprimer/ })).toBeNull();
  });

  it('clic droit : ouvre le menu contextuel au pointeur, sans le menu du navigateur', async () => {
    const props = setup();
    const card = screen.getByTestId('step-card');
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 120,
      clientY: 340,
    });
    card.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(props.onContextMenu).toHaveBeenCalledWith(props.step, { x: 120, y: 340 });
    expect(props.onEdit).not.toHaveBeenCalled();
  });

  it('touche Menu ou Maj+F10 sur la carte : ouvre le menu contextuel', async () => {
    const props = setup();
    const main = screen.getByRole('button', { name: /Musée du Louvre Musée/ });
    await fireEvent.keyDown(main, { key: 'ContextMenu' });
    expect(props.onContextMenu).toHaveBeenCalledTimes(1);
    await fireEvent.keyDown(main, { key: 'F10', shiftKey: true });
    expect(props.onContextMenu).toHaveBeenCalledTimes(2);
    await fireEvent.keyDown(main, { key: 'F10' });
    expect(props.onContextMenu).toHaveBeenCalledTimes(2);
  });

  it('en lecture seule, n’est pas déplaçable', () => {
    setup({ canEdit: false });
    expect(screen.getByTestId('step-card').getAttribute('draggable')).toBe('false');
  });

  it('variante compacte (idées) : une ligne fine, nom seul visible (type et durée pour les lecteurs d’écran), nom complet en infobulle', () => {
    setup({ dense: true });
    const card = screen.getByTestId('step-card');
    expect(card.classList.contains('dense')).toBe(true);
    const meta = card.querySelector('.meta')!;
    expect(meta.classList.contains('visually-hidden')).toBe(true);
    const main = screen.getByRole('button', { name: /Musée du Louvre Musée/ });
    expect(main.getAttribute('title')).toBe('Musée du Louvre');
  });

  it('variante normale : type et durée visibles', () => {
    setup();
    const meta = screen.getByTestId('step-card').querySelector('.meta')!;
    expect(meta.classList.contains('visually-hidden')).toBe(false);
  });

  it('variante compacte dans un jour : horloge, début et fin à droite, temps libre gardé', () => {
    setup({
      dense: true,
      time: {
        key: 's1',
        kind: 'step',
        start: { time: '08:35', dayOffset: 0 },
        end: { time: '10:35', dayOffset: 0 },
        timezone: 'Europe/Paris',
        freeBeforeMin: 30,
        issues: [],
      },
    });
    // Début et fin, puis l'icône d'horloge à droite, après l'heure de fin.
    expect(screen.getByTestId('step-start').textContent).toBe('08:35');
    expect(screen.getByText('→ 10:35')).toBeTruthy();
    const icon = screen.getByTestId('clock-icon');
    expect(icon.parentElement?.lastElementChild).toBe(icon);
    expect(screen.getByText('08:35 → 10:35')).toBeTruthy();
    expect(screen.getByTestId('free-time').textContent).toContain('30 min de temps libre');
  });

  it('lieu fermé ce jour : pastille et proposition de déplacement', async () => {
    const onMoveToDay = vi.fn();
    const props = setup({
      opening: { status: { kind: 'closed_day' }, moveTo: { dayId: 'd2', label: 'jour 2' } },
      onMoveToDay,
    });
    expect(screen.getByText('Fermé ce jour')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Déplacer au jour 2' }));
    expect(onMoveToDay).toHaveBeenCalledWith(props.step, 'd2');
  });

  it('lecture seule : pastille sans bouton de déplacement', () => {
    setup({
      canEdit: false,
      opening: { status: { kind: 'closed_day' }, moveTo: { dayId: 'd2', label: 'jour 2' } },
      onMoveToDay: vi.fn(),
    });
    expect(screen.getByText('Fermé ce jour')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Déplacer/ })).toBeNull();
  });

  it('visite hors des horaires : fermeture ou ouverture', () => {
    setup({ opening: { status: { kind: 'closes_early', at: '18:30' }, moveTo: null } });
    expect(screen.getByText('Ferme à 18 h 30')).toBeTruthy();
  });

  it('arrivée avant l’ouverture', () => {
    setup({ opening: { status: { kind: 'opens_later', at: '10:00' }, moveTo: null } });
    expect(screen.getByText('Ouvre à 10 h')).toBeTruthy();
  });
});
