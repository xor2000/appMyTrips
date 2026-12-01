import { describe, expect, it } from 'vitest';
import { checkOpening, isOpenOnDate, openingWeekLines, parseOpeningHours } from './opening';

const t = (time: string, dayOffset = 0) => ({ time, dayOffset });
// 2026-04-13 est un lundi.
const MONDAY = '2026-04-13';
const TUESDAY = '2026-04-14';
const SUNDAY = '2026-04-19';

describe('parseOpeningHours', () => {
  it('lit 24/7', () => {
    const week = parseOpeningHours('24/7');
    expect(week?.[0]).toEqual([{ from: 0, to: 1440 }]);
    expect(week?.[6]).toEqual([{ from: 0, to: 1440 }]);
  });

  it('lit des plages de jours et plusieurs plages horaires', () => {
    const week = parseOpeningHours('Mo-Fr 09:00-12:00,14:00-18:00; Sa 10:00-17:00');
    expect(week?.[0]).toEqual([
      { from: 540, to: 720 },
      { from: 840, to: 1080 },
    ]);
    expect(week?.[5]).toEqual([{ from: 600, to: 1020 }]);
    expect(week?.[6]).toEqual([]);
  });

  it('applique la dernière règle pour un jour déjà décrit', () => {
    const week = parseOpeningHours('Mo-Su 10:00-18:00; Mo off');
    expect(week?.[0]).toEqual([]);
    expect(week?.[1]).toEqual([{ from: 600, to: 1080 }]);
  });

  it('accepte une liste de jours, une plage qui reboucle et « closed »', () => {
    const week = parseOpeningHours('Sa-Mo 10:00-12:00; We,Fr 08:00-09:00; Tu closed');
    expect(week?.[5]).toEqual([{ from: 600, to: 720 }]);
    expect(week?.[6]).toEqual([{ from: 600, to: 720 }]);
    expect(week?.[0]).toEqual([{ from: 600, to: 720 }]);
    expect(week?.[1]).toEqual([]);
    expect(week?.[2]).toEqual([{ from: 480, to: 540 }]);
    expect(week?.[4]).toEqual([{ from: 480, to: 540 }]);
    expect(week?.[3]).toEqual([]);
  });

  it('une plage sans jours vaut pour toute la semaine', () => {
    const week = parseOpeningHours('10:00-18:00');
    expect(week?.every((d) => d.length === 1)).toBe(true);
  });

  it('une plage qui passe minuit déborde sur le lendemain', () => {
    const week = parseOpeningHours('Fr 20:00-02:00');
    expect(week?.[4]).toEqual([{ from: 1200, to: 1560 }]);
  });

  it('lit une règle additionnelle séparée par une virgule', () => {
    const week = parseOpeningHours('Mo 10:00-12:00, We 14:00-16:00');
    expect(week?.[0]).toEqual([{ from: 600, to: 720 }]);
    expect(week?.[2]).toEqual([{ from: 840, to: 960 }]);
  });

  it('ignore les jours fériés et les vacances scolaires', () => {
    const week = parseOpeningHours(
      'Tu-Su 10:00-18:00; PH off; Su,PH 11:00-17:00; SH Mo 09:00-10:00',
    );
    expect(week?.[0]).toEqual([]);
    expect(week?.[6]).toEqual([{ from: 660, to: 1020 }]);
  });

  it('ignore la casse et les espaces superflus', () => {
    const week = parseOpeningHours('  mo-fr  09:00 - 18:00 ;  ');
    expect(week?.[0]).toEqual([{ from: 540, to: 1080 }]);
  });

  it.each([
    [''],
    ['   '],
    ['Jan-Mar 10:00-17:00'],
    ['Mo-Fr 10:00+'],
    ['Mo-Fr sunrise-sunset'],
    ['Mo-Fr 10:00-18:00 "sur rendez-vous"'],
    ['week 1-20 Mo 10:00-12:00'],
    ['Mo[1] 10:00-12:00'],
    ['Mo-Fr 25:00-26:00'],
    ['Mo-Fr 10:00-18:00 || "fermé"'],
    ['n’importe quoi'],
    ['PH off'],
  ])('renvoie null pour un format non pris en charge : %s', (text) => {
    expect(parseOpeningHours(text)).toBeNull();
  });
});

describe('isOpenOnDate', () => {
  it('ouvert au moins une fois dans la journée, fermé, ou inconnu', () => {
    expect(isOpenOnDate('Tu-Su 10:00-18:00', TUESDAY)).toBe(true);
    expect(isOpenOnDate('Tu-Su 10:00-18:00', MONDAY)).toBe(false);
    expect(isOpenOnDate('Jan-Mar 10:00-17:00', MONDAY)).toBeNull();
    expect(isOpenOnDate(null, MONDAY)).toBeNull();
    expect(isOpenOnDate('Tu-Su 10:00-18:00', '2026-13-45')).toBeNull();
  });
});

describe('checkOpening', () => {
  const hours = 'Tu-Su 10:00-18:00';

  it('inconnu sans horaires ou avec un format non compris', () => {
    expect(checkOpening(null, MONDAY, t('10:00'), t('11:00'))).toEqual({ kind: 'unknown' });
    expect(checkOpening('Jan-Mar 10:00-17:00', MONDAY, t('10:00'), t('11:00'))).toEqual({
      kind: 'unknown',
    });
  });

  it('ouvert quand la visite tient dans une plage', () => {
    expect(checkOpening(hours, TUESDAY, t('10:00'), t('18:00'))).toEqual({ kind: 'open' });
  });

  it('fermé toute la journée', () => {
    expect(checkOpening(hours, MONDAY, t('11:30'), t('14:00'))).toEqual({ kind: 'closed_day' });
  });

  it('ferme avant la fin de la visite', () => {
    expect(checkOpening(hours, TUESDAY, t('17:30'), t('18:30'))).toEqual({
      kind: 'closes_early',
      at: '18:00',
    });
  });

  it('arrivée après la fermeture', () => {
    expect(checkOpening(hours, TUESDAY, t('19:00'), t('20:00'))).toEqual({
      kind: 'closes_early',
      at: '18:00',
    });
  });

  it('arrivée avant l’ouverture', () => {
    expect(checkOpening(hours, SUNDAY, t('09:00'), t('11:00'))).toEqual({
      kind: 'opens_later',
      at: '10:00',
    });
  });

  it('pause de midi : arrivée pendant la fermeture', () => {
    const lunch = 'Mo-Fr 09:00-12:00,14:00-18:00';
    expect(checkOpening(lunch, MONDAY, t('12:30'), t('13:30'))).toEqual({
      kind: 'opens_later',
      at: '14:00',
    });
    expect(checkOpening(lunch, MONDAY, t('11:00'), t('13:00'))).toEqual({
      kind: 'closes_early',
      at: '12:00',
    });
  });

  it('suit une plage ouverte la veille après minuit', () => {
    expect(checkOpening('Fr 20:00-02:00', '2026-04-18', t('01:00'), t('01:30'))).toEqual({
      kind: 'open',
    });
    expect(checkOpening('Fr 20:00-02:00', '2026-04-17', t('23:00'), t('01:00', 1))).toEqual({
      kind: 'open',
    });
  });

  it('plages contiguës ou 24/7 : une visite à cheval reste ouverte', () => {
    expect(checkOpening('24/7', MONDAY, t('23:00'), t('01:00', 1))).toEqual({ kind: 'open' });
    expect(checkOpening('Mo-Fr 09:00-12:00,12:00-18:00', MONDAY, t('11:00'), t('13:00'))).toEqual({
      kind: 'open',
    });
  });

  it('une visite le lendemain (+1 j) se compare au lendemain', () => {
    expect(checkOpening(hours, MONDAY, t('10:00', 1), t('11:00', 1))).toEqual({ kind: 'open' });
  });

  it('inconnu pour une date invalide', () => {
    expect(checkOpening(hours, 'pas une date', t('10:00'), t('11:00'))).toEqual({
      kind: 'unknown',
    });
  });

  it('heure affichée au format HH:mm même au-delà de minuit', () => {
    expect(checkOpening('Sa 20:00-02:00', '2026-04-18', t('23:00'), t('03:00', 1))).toEqual({
      kind: 'closes_early',
      at: '02:00',
    });
  });
});

describe('openingWeekLines', () => {
  it('plages de chaque jour, « Fermé » sans plage', () => {
    expect(openingWeekLines('Mo-Fr 09:00-12:00,14:00-18:00; Sa 10:00-13:00')).toEqual([
      '09:00–12:00, 14:00–18:00',
      '09:00–12:00, 14:00–18:00',
      '09:00–12:00, 14:00–18:00',
      '09:00–12:00, 14:00–18:00',
      '09:00–12:00, 14:00–18:00',
      '10:00–13:00',
      'Fermé',
    ]);
  });

  it('24/7, fin après minuit et plages contiguës regroupées', () => {
    expect(openingWeekLines('24/7')?.[0]).toBe('24 h/24');
    expect(openingWeekLines('Fr 20:00-02:00')?.[4]).toBe('20:00–02:00');
    expect(openingWeekLines('Mo 09:00-12:00,12:00-18:00')?.[0]).toBe('09:00–18:00');
  });

  it('format non compris ou absent : null', () => {
    expect(openingWeekLines('Jan-Mar 10:00-17:00')).toBeNull();
    expect(openingWeekLines(null)).toBeNull();
  });
});
