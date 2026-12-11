/**
 * Emparejamiento de un reporte con las aristas del grafo vial (función pura).
 * Devuelve TODAS las aristas dentro del radio: en OSM una avenida de doble calzada
 * o una cuadra fragmentada son varias aristas, y cerrar solo una dejaría rutas abiertas.
 */
import type { EdgeId, LngLat, RoadEdge } from '../../types/domain';
import { pointToPolylineMeters } from './geo';

export const DEFAULT_BLOCK_RADIUS_M = 25;

export interface EdgeMatch {
  edgeId: EdgeId;
  distanceM: number;
}

/** Aristas dentro del radio con su distancia estimada, ordenadas por distancia y luego por ID. */
export function matchEdgesWithinRadius(
  coords: LngLat,
  edges: readonly RoadEdge[],
  radiusMeters: number = DEFAULT_BLOCK_RADIUS_M,
): EdgeMatch[] {
  const matches: EdgeMatch[] = [];
  for (const edge of edges) {
    const distanceM = pointToPolylineMeters(coords, edge.geometry);
    if (distanceM <= radiusMeters) matches.push({ edgeId: edge.id, distanceM });
  }
  return matches.sort((x, y) => x.distanceM - y.distanceM || x.edgeId.localeCompare(y.edgeId));
}

/**
 * IDs de todas las aristas a una distancia ≤ radiusMeters de `coords`.
 * Si no se pasan aristas del grafo, devuelve `fallbackEdgeIds` (manuales o precargados) sin duplicados.
 */
export function getEdgesWithinRadius(
  coords: readonly [number, number],
  edges: readonly RoadEdge[] | undefined,
  radiusMeters: number = DEFAULT_BLOCK_RADIUS_M,
  fallbackEdgeIds: readonly EdgeId[] = [],
): EdgeId[] {
  if (!edges || edges.length === 0) return [...new Set(fallbackEdgeIds)];
  const ids = matchEdgesWithinRadius([coords[0], coords[1]], edges, radiusMeters).map((m) => m.edgeId);
  return [...new Set(ids)];
}
