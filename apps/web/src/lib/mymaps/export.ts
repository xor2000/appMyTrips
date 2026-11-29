import {
  LEG_MODE_INFO,
  STEP_TYPE_INFO,
  decodePolyline,
  legPairKey,
  placeDescription,
  requiredLegs,
  sortByPosition,
  type KmlDocument,
  type KmlLine,
  type KmlPlace,
  type Step,
} from '@mytrips/core';
import { formatDuration } from '#lib/format.ts';
import type { DayView } from '#lib/trips/dayViews.ts';

/**
 * Export d'un jour ou des idées vers Google My Maps (fichier KML, `core.toKml`). Les couleurs
 * du thème sont des variables CSS : la page les résout (`resolveColor`) au moment de l'export.
 */

export interface MyMapsExportOptions {
  /** Tracés des trajets (jour seulement). */
  legs: boolean;
  /** Description : horaires, durée, adresse, réservation, notes. */
  details: boolean;
  /** Couleur du repère selon la catégorie. */
  colors: boolean;
  /** « 1. Nom » dans l'ordre. */
  numbered: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: MyMapsExportOptions = {
  legs: true,
  details: true,
  colors: true,
  numbered: false,
};

/** Résout une variable CSS (`--type-museum`) en couleur `#rrggbb`, ou undefined. */
export type ColorResolver = (cssVar: string) => string | undefined;

interface PlaceSource {
  name: string;
  lat: number;
  lng: number;
  colorVar: string;
  details: Parameters<typeof placeDescription>[0];
  folder: string | null;
}

function toPlaces(
  sources: PlaceSource[],
  options: MyMapsExportOptions,
  resolveColor: ColorResolver,
): KmlPlace[] {
  return sources.map((s, i) => {
    const place: KmlPlace = {
      name: options.numbered ? `${i + 1}. ${s.name}` : s.name,
      lat: s.lat,
      lng: s.lng,
    };
    if (options.details) {
      const text = [placeDescription(s.details), s.folder ? `Dossier : ${s.folder}` : '']
        .filter(Boolean)
        .join('\n');
      if (text) place.description = text;
    }
    if (options.colors) {
      const color = resolveColor(s.colorVar);
      if (color) place.color = color;
    }
    return place;
  });
}

function stepSource(
  s: Step,
  folder: string | null,
  time?: { start: string; end: string },
): PlaceSource | null {
  if (s.lat === null || s.lng === null) return null;
  return {
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    colorVar: STEP_TYPE_INFO[s.type ?? 'other'].color,
    folder,
    details: {
      start: time?.start,
      end: time?.end,
      durationMin: s.durationMin,
      address: s.address,
      bookingRef: s.bookingRef,
      bookingUrl: s.bookingUrl,
      openingHours: s.openingHours,
      notes: s.notes,
    },
  };
}

/** Repères et trajets d'un jour, dans l'ordre de sa timeline. */
export function dayKmlDocument(
  view: DayView,
  name: string,
  options: MyMapsExportOptions,
  resolveColor: ColorResolver,
): KmlDocument {
  const sources: PlaceSource[] = [];
  const seenStays = new Set<string>();
  const timeOf = (key: string) => {
    const t = view.times.get(key);
    return t ? { start: t.start.time, end: t.end.time } : undefined;
  };
  for (const item of view.items) {
    if (item.kind === 'step') {
      const s = stepSource(item.step, null, timeOf(item.key));
      if (s) sources.push(s);
    } else if (item.kind === 'group') {
      for (const child of item.children) {
        const s = stepSource(child, item.group.name, timeOf(child.id));
        if (s) sources.push(s);
      }
    } else if (!seenStays.has(item.stay.id)) {
      // Un séjour apparaît matin et soir : un seul repère.
      seenStays.add(item.stay.id);
      sources.push({
        name: item.stay.name,
        lat: item.stay.lat,
        lng: item.stay.lng,
        colorVar: '--type-hotel',
        folder: null,
        details: { address: item.stay.address, bookingRef: item.stay.bookingRef },
      });
    }
  }

  const lines: KmlLine[] = [];
  if (options.legs) {
    for (const r of requiredLegs(view.items)) {
      const pair = view.pairs.get(r.fromKey);
      const leg = pair?.leg;
      if (!leg || legPairKey(leg.fromKey, leg.toKey) !== legPairKey(r.fromKey, r.toKey)) continue;
      const label = LEG_MODE_INFO[leg.mode].label;
      const color = pair.color ? resolveColor(pair.color) : undefined;
      lines.push({
        name: leg.durationMin !== null ? `${label} · ${formatDuration(leg.durationMin)}` : label,
        ...(color ? { color } : {}),
        points: leg.geometry
          ? decodePolyline(leg.geometry)
          : [
              { lat: r.from.lat, lng: r.from.lng },
              { lat: r.to.lat, lng: r.to.lng },
            ],
      });
    }
  }
  return { name, places: toPlaces(sources, options, resolveColor), lines };
}

/** Repères des idées : racines triées, étapes des dossiers dépliées à leur place. */
export function ideasKmlDocument(
  ideas: readonly Step[],
  name: string,
  options: MyMapsExportOptions,
  resolveColor: ColorResolver,
): KmlDocument {
  const sources: PlaceSource[] = [];
  const roots = sortByPosition(ideas.filter((s) => s.parentId === null));
  for (const root of roots) {
    if (root.kind === 'group') {
      const children = sortByPosition(ideas.filter((s) => s.parentId === root.id));
      for (const child of children) {
        const s = stepSource(child, root.name);
        if (s) sources.push(s);
      }
    } else {
      const s = stepSource(root, null);
      if (s) sources.push(s);
    }
  }
  return { name, places: toPlaces(sources, options, resolveColor), lines: [] };
}

/** Nom de fichier : « nom-du-voyage-suffixe.kml », en ASCII. */
export function kmlFileName(tripName: string, suffix: string): string {
  const slug = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  return `${slug(tripName) || 'mytrips'}-${slug(suffix)}.kml`;
}
