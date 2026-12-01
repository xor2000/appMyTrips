import {
  checkOpeningWeek,
  dayTimeline,
  isWeekOpenOnDate,
  parseOpeningHours,
  type Day,
  type Leg,
  type OpeningStatus,
  type ScheduledItem,
  type Stay,
  type Step,
  type TimelineItem,
} from '@mytrips/core';
import { dayPairs, type DayPair } from '#lib/legs/legs.ts';
import { mapPoints } from '#lib/map/points.ts';

/** Lieu fermé ou visite en dehors des horaires d'ouverture. */
export interface OpeningAlert {
  status: Exclude<OpeningStatus, { kind: 'open' } | { kind: 'unknown' }>;
  /** Lieu fermé ce jour : premier autre jour du voyage où il ouvre (sinon null). */
  moveTo: { dayId: string; label: string } | null;
}

/**
 * Tout ce qu'il faut pour dessiner un jour, quel que soit l'affichage (liste ou colonnes du plein
 * écran) : les deux affichages partagent ces calculs.
 */
export interface DayView {
  day: Day;
  /** Rang du jour (0 = J1). */
  index: number;
  items: TimelineItem[];
  /** Paires d'étapes consécutives (trajets requis), indexées par leur départ. */
  pairs: Map<string, DayPair>;
  /** Horaires calculés, par clé d'étape. */
  times: Map<string, ScheduledItem>;
  /** Numéros de carte, par clé d'étape (idées exclues). */
  labels: Map<string, string>;
  /** Alertes d'ouverture, par clé d'étape (seulement les lieux en défaut). */
  opening: Map<string, OpeningAlert>;
  /** Lieux fermés ce jour et visites hors des horaires (bandeau du jour). */
  openingCounts: { closed: number; outside: number };
}

/** Alertes d'ouverture des étapes d'un jour, d'après leurs horaires calculés. */
function openingAlerts(
  day: Day,
  steps: Step[],
  times: Map<string, ScheduledItem>,
  days: Day[],
): Map<string, OpeningAlert> {
  const alerts = new Map<string, OpeningAlert>();
  for (const step of steps) {
    if (step.kind !== 'step' || !step.openingHours) continue;
    const time = times.get(step.id);
    if (!time) continue;
    // Horaires analysés une seule fois par étape (vérification du jour et jours ouverts).
    const week = parseOpeningHours(step.openingHours);
    const status = checkOpeningWeek(week, day.date, time.start, time.end);
    if (status.kind === 'open' || status.kind === 'unknown') continue;
    let moveTo: OpeningAlert['moveTo'] = null;
    if (status.kind === 'closed_day') {
      const index = days.findIndex(
        (d) => d.id !== day.id && isWeekOpenOnDate(week, d.date) === true,
      );
      const target = days[index];
      if (target) moveTo = { dayId: target.id, label: `jour ${index + 1}` };
    }
    alerts.set(step.id, { status, moveTo });
  }
  return alerts;
}

export function buildDayViews(
  data: { days: Day[]; steps: Step[]; stays: Stay[]; legs: Leg[] },
  schedules: Map<string, { items: ScheduledItem[] }>,
): DayView[] {
  return data.days.map((day, index) => {
    const daySteps = data.steps.filter((s) => s.dayId === day.id);
    const items = dayTimeline(day.date, daySteps, data.stays);
    const labels = new Map(
      mapPoints(data, day.id)
        .filter((p) => !p.idea)
        .map((p) => [p.key, p.label]),
    );
    const times = new Map((schedules.get(day.id)?.items ?? []).map((i) => [i.key, i]));
    const opening = openingAlerts(day, daySteps, times, data.days);
    const closed = [...opening.values()].filter((a) => a.status.kind === 'closed_day').length;
    return {
      day,
      index,
      items,
      pairs: dayPairs(items, data.legs),
      times,
      labels,
      opening,
      openingCounts: { closed, outside: opening.size - closed },
    };
  });
}
