import type { LngLat } from '../../types/domain';
import type { EngineError } from '../errors';
import type { RoadSegmentInput } from '../graph/types';
import { err, ok, type Result } from '../result';
import type { Bbox } from './buildGrid';

export type { Bbox };

export interface Building {
  id: string;
  centroid: LngLat;
  footprint: readonly LngLat[];
  heightM?: number;
  levels?: number;
}

export interface HealthFacility {
  id: string;
  name?: string;
  position: LngLat;
  kind: string;
}

export interface ParsedOsm {
  segments: RoadSegmentInput[];
  buildings: Building[];
  healthFacilities: HealthFacility[];
}

/** Clases de vía transitables para vehículos. */
export const DRIVABLE_HIGHWAYS: readonly string[] = [
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'service',
];

/** Velocidad base (km/h) por clase de vía cuando no hay `maxspeed` interpretable. */
export const SPEED_BY_HIGHWAY: Readonly<Record<string, number>> = {
  motorway: 80,
  motorway_link: 50,
  trunk: 70,
  trunk_link: 40,
  primary: 50,
  primary_link: 40,
  secondary: 40,
  secondary_link: 30,
  tertiary: 40,
  tertiary_link: 30,
  unclassified: 30,
  residential: 30,
  living_street: 20,
  service: 20,
};

export const DEFAULT_SPEED_KMH = 30;
export const METERS_PER_LEVEL = 3;
const MPH_TO_KMH = 1.609344;
const HEALTH_AMENITIES: readonly string[] = ['hospital', 'clinic', 'doctors'];

type Tags = Record<string, string>;

/** Consulta Overpass QL (una sola llamada) para vías, edificios y centros de salud del bbox. */
export function buildOverpassQuery(bbox: Bbox): string {
  const area = `(${bbox.south},${bbox.west},${bbox.north},${bbox.east})`;
  const highways = DRIVABLE_HIGHWAYS.join('|');
  const amenities = HEALTH_AMENITIES.join('|');
  return [
    '[out:json][timeout:60];',
    '(',
    `  way["highway"~"^(${highways})$"]${area};`,
    `  way["building"]${area};`,
    `  nwr["amenity"~"^(${amenities})$"]${area};`,
    `  nwr["healthcare"]${area};`,
    ');',
    'out geom;',
  ].join('\n');
}

function parseNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:m)?\s*$/i.exec(value);
  if (!m) return undefined;
  const n = Number(m[1].replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Velocidad base en km/h, siempre > 0. */
export function speedFromTags(tags: Tags): number {
  const raw = tags['maxspeed'];
  if (raw !== undefined) {
    const m = /^\s*(\d+(?:\.\d+)?)\s*(km\/h|kmh|kph|mph)?\s*$/i.exec(raw);
    if (m) {
      const n = Number(m[1]);
      const factor = m[2] !== undefined && m[2].toLowerCase() === 'mph' ? MPH_TO_KMH : 1;
      const kmh = n * factor;
      if (Number.isFinite(kmh) && kmh > 0) return kmh;
    }
  }
  const byClass = SPEED_BY_HIGHWAY[tags['highway'] ?? ''];
  return byClass !== undefined ? byClass : DEFAULT_SPEED_KMH;
}

/** `height` numérico tiene prioridad; si no, `building:levels × 3`; si no, sin altura. */
export function heightFromTags(tags: Tags): { heightM?: number; levels?: number } {
  const result: { heightM?: number; levels?: number } = {};
  const levels = parseNumber(tags['building:levels']);
  if (levels !== undefined) result.levels = levels;
  const height = parseNumber(tags['height']);
  if (height !== undefined) result.heightM = height;
  else if (levels !== undefined) result.heightM = levels * METERS_PER_LEVEL;
  return result;
}

/** Sentido único: oneway yes/1/true o rotonda. `-1` indica sentido inverso a la geometría. */
export function readOneway(tags: Tags): { oneway: boolean; reversed: boolean } {
  const v = (tags['oneway'] ?? '').toLowerCase();
  if (v === '-1') return { oneway: true, reversed: true };
  if (v === 'yes' || v === '1' || v === 'true') return { oneway: true, reversed: false };
  if (tags['junction'] === 'roundabout') return { oneway: true, reversed: false };
  return { oneway: false, reversed: false };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readTags(v: unknown): Tags {
  const tags: Tags = {};
  if (!isRecord(v)) return tags;
  for (const key of Object.keys(v)) {
    const value = v[key];
    if (typeof value === 'string') tags[key] = value;
  }
  return tags;
}

function readGeometry(v: unknown): LngLat[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: LngLat[] = [];
  for (const p of v as unknown[]) {
    if (!isRecord(p)) return undefined;
    const { lat, lon } = p;
    if (typeof lat !== 'number' || typeof lon !== 'number') return undefined;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
    out.push([lon, lat]);
  }
  return out;
}

function centroidOf(points: readonly LngLat[]): LngLat {
  const closed =
    points.length > 1 &&
    points[0][0] === points[points.length - 1][0] &&
    points[0][1] === points[points.length - 1][1];
  const pts = closed ? points.slice(0, -1) : points;
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p[0];
    sy += p[1];
  }
  return [sx / pts.length, sy / pts.length];
}

function isHealth(tags: Tags): boolean {
  const amenity = tags['amenity'];
  return (
    (amenity !== undefined && HEALTH_AMENITIES.includes(amenity)) || tags['healthcare'] !== undefined
  );
}

/**
 * Clasifica los elementos de una respuesta Overpass (`out geom`).
 * Cada elemento cae en una sola categoría, con prioridad vía > centro de salud > edificio.
 * Los elementos `relation` (multipolígonos) se ignoran.
 */
export function parseOverpass(json: unknown): Result<ParsedOsm, EngineError> {
  if (!isRecord(json) || !Array.isArray(json['elements'])) {
    const remark = isRecord(json) && typeof json['remark'] === 'string' ? json['remark'] : undefined;
    const reason = remark !== undefined ? `Falta el arreglo "elements": ${remark}` : 'Falta el arreglo "elements"';
    return err({ kind: 'OVERPASS_PARSE', reason });
  }
  const parsed: ParsedOsm = { segments: [], buildings: [], healthFacilities: [] };

  for (const el of json['elements'] as unknown[]) {
    if (!isRecord(el)) continue;
    const type = el['type'];
    const rawId = el['id'];
    if ((type !== 'way' && type !== 'node') || typeof rawId !== 'number') continue;
    const tags = readTags(el['tags']);
    const id = `${type === 'way' ? 'w' : 'n'}${rawId}`;
    const geometry = type === 'way' ? readGeometry(el['geometry']) : undefined;

    if (type === 'way') {
      if (geometry === undefined || geometry.length === 0) continue;
      const highway = tags['highway'];
      if (highway !== undefined && DRIVABLE_HIGHWAYS.includes(highway)) {
        if (geometry.length < 2) continue;
        const { oneway, reversed } = readOneway(tags);
        const segment: RoadSegmentInput = {
          id,
          coordinates: reversed ? [...geometry].reverse() : geometry,
          baseSpeedKmh: speedFromTags(tags),
        };
        if (oneway) segment.oneway = true;
        if (tags['name'] !== undefined) segment.name = tags['name'];
        parsed.segments.push(segment);
        continue;
      }
      if (isHealth(tags)) {
        const facility: HealthFacility = {
          id,
          position: centroidOf(geometry),
          kind: tags['amenity'] ?? tags['healthcare'] ?? 'healthcare',
        };
        if (tags['name'] !== undefined) facility.name = tags['name'];
        parsed.healthFacilities.push(facility);
        continue;
      }
      if (tags['building'] !== undefined && geometry.length >= 3) {
        parsed.buildings.push({
          id,
          centroid: centroidOf(geometry),
          footprint: geometry,
          ...heightFromTags(tags),
        });
      }
      continue;
    }

    // node: solo centros de salud
    const lat = el['lat'];
    const lon = el['lon'];
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (isHealth(tags)) {
      const facility: HealthFacility = {
        id,
        position: [lon, lat],
        kind: tags['amenity'] ?? tags['healthcare'] ?? 'healthcare',
      };
      if (tags['name'] !== undefined) facility.name = tags['name'];
      parsed.healthFacilities.push(facility);
    }
  }

  return ok(parsed);
}

function elementsOf(response: unknown): unknown[] {
  return isRecord(response) && Array.isArray(response['elements'])
    ? (response['elements'] as unknown[])
    : [];
}

/**
 * Fusiona varias respuestas Overpass en una sola, sin duplicar elementos (`type` + `id`; gana la
 * primera aparición). Los ways que traen `nodes` en lugar de `geometry` (salida `out body; >;`)
 * reciben su geometría desde los nodos de la fusión; si falta algún nodo, el way se descarta.
 * El resultado es compatible con `parseOverpass`.
 */
export function mergeOverpassResponses(responses: readonly unknown[]): { elements: unknown[] } {
  const seen = new Set<string>();
  const merged: Record<string, unknown>[] = [];
  const nodePos = new Map<number, { lat: number; lon: number }>();
  for (const response of responses) {
    for (const el of elementsOf(response)) {
      if (!isRecord(el)) continue;
      const key = `${String(el['type'])}:${String(el['id'])}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(el);
      const { id, lat, lon } = el;
      if (el['type'] === 'node' && typeof id === 'number' && typeof lat === 'number' && typeof lon === 'number') {
        nodePos.set(id, { lat, lon });
      }
    }
  }
  const elements: unknown[] = [];
  for (const el of merged) {
    const refs = el['nodes'];
    if (el['type'] !== 'way' || el['geometry'] !== undefined || !Array.isArray(refs)) {
      elements.push(el);
      continue;
    }
    const geometry: { lat: number; lon: number }[] = [];
    let complete = true;
    for (const ref of refs as unknown[]) {
      const p = typeof ref === 'number' ? nodePos.get(ref) : undefined;
      if (p === undefined) {
        complete = false;
        break;
      }
      geometry.push(p);
    }
    if (complete) elements.push({ ...el, geometry });
  }
  return { elements };
}