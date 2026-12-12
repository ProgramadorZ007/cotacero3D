/**
 * Capas de vías, ruta, motobombas y bloqueos del mapa: GeoJSON y estilo como
 * funciones puras (sin MapLibre en tiempo de ejecución, solo tipos).
 */
import type { ExpressionSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import type {
  EdgeId,
  FloodLevel,
  PumpPlacement,
  RoadEdge,
  RouteResult,
} from '../../types/domain'
import { ACTIVE_ROUTE_COLOR } from '../hud/tabs/RoutesTab'
import { levelPresentation } from '../lib/levels'

export const ROADS_SOURCE_ID = 'vias'
export const ROADS_LAYER_ID = 'vias-nivel'
export const BLOCKED_SOURCE_ID = 'bloqueos'
export const BLOCKED_LAYER_ID = 'bloqueos-reporte'
export const ROUTE_SOURCE_ID = 'ruta'
export const ROUTE_LAYER_ID = 'ruta-ambulancia'
export const PUMPS_SOURCE_ID = 'motobombas'
export const PUMPS_LAYER_ID = 'motobombas'

/** Color de las motobombas y de la ruta activa (Cyan). */
export const PUMP_COLOR = ACTIVE_ROUTE_COLOR
/** Crimson de los tramos bloqueados por reporte confirmado. */
export const BLOCKED_COLOR = '#EF4444'

/** Normaliza un nivel desconocido a Nivel 1. */
function normalizeLevel(level: FloodLevel | undefined): FloodLevel {
  return level === 2 || level === 3 ? level : 1
}

/** Color del tramo por nivel; ausente equivale a Nivel 1. */
export function roadColor(level: FloodLevel | undefined): string {
  return levelPresentation(normalizeLevel(level)).colorHex
}

/** Opacidad del tramo por nivel: Nivel 2 y 3 más opacos que Nivel 1. */
export function roadOpacity(level: FloodLevel | undefined): number {
  const l = normalizeLevel(level)
  return l === 1 ? 0.35 : l === 2 ? 0.9 : 1
}

/** Ancho (px) del tramo por nivel: Nivel 2 y 3 más anchos que Nivel 1. */
export function roadWidth(level: FloodLevel | undefined): number {
  const l = normalizeLevel(level)
  return l === 1 ? 1.5 : l === 2 ? 3 : 4
}

const LEVEL_STATE: ExpressionSpecification = [
  'coalesce',
  ['feature-state', 'level'],
  1,
]

/** `line-color` según `feature-state.level`; sin estado, Nivel 1. */
export const roadColorExpr: ExpressionSpecification = [
  'match',
  LEVEL_STATE,
  2,
  roadColor(2),
  3,
  roadColor(3),
  roadColor(1),
]

/** `line-opacity` según `feature-state.level`. */
export const roadOpacityExpr: ExpressionSpecification = [
  'match',
  LEVEL_STATE,
  2,
  roadOpacity(2),
  3,
  roadOpacity(3),
  roadOpacity(1),
]

/** `line-width` según `feature-state.level`. */
export const roadWidthExpr: ExpressionSpecification = [
  'match',
  LEVEL_STATE,
  2,
  roadWidth(2),
  3,
  roadWidth(3),
  roadWidth(1),
]

function lineCoordinates(edge: RoadEdge): number[][] {
  return edge.geometry.map(([lng, lat]) => [lng, lat])
}

/** Un feature por `RoadEdge`, con `id` como propiedad (para `promoteId`). */
export function roadsFeatureCollection(
  edges: readonly RoadEdge[],
): FeatureCollection<LineString, { id: string }> {
  return {
    type: 'FeatureCollection',
    features: edges.map((edge) => ({
      type: 'Feature',
      properties: { id: edge.id },
      geometry: { type: 'LineString', coordinates: lineCoordinates(edge) },
    })),
  }
}

/** Geometría de la ruta con `found` verdadero; vacía en otro caso. */
export function routeFeatureCollection(
  route: RouteResult | null,
): FeatureCollection<LineString> {
  if (route === null || !route.found || route.geometry.length < 2) {
    return { type: 'FeatureCollection', features: [] }
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: route.geometry.map(([lng, lat]) => [lng, lat]),
        },
      },
    ],
  }
}

/** Un punto por motobomba; `rank` es su posición en el ranking (desde 1). */
export function pumpsFeatureCollection(
  pumps: readonly PumpPlacement[],
): FeatureCollection<Point, { rank: number }> {
  return {
    type: 'FeatureCollection',
    features: pumps.map(
      (pump, index): Feature<Point, { rank: number }> => ({
        type: 'Feature',
        properties: { rank: index + 1 },
        geometry: {
          type: 'Point',
          coordinates: [pump.position[0], pump.position[1]],
        },
      }),
    ),
  }
}

/** Solo los tramos cuyo id está en `ids`, uno por tramo, en el orden de `edges`. */
export function blockedFeatureCollection(
  edges: readonly RoadEdge[],
  ids: readonly EdgeId[],
): FeatureCollection<LineString> {
  const wanted = new Set(ids)
  return {
    type: 'FeatureCollection',
    features: edges
      .filter((edge) => wanted.has(edge.id))
      .map((edge) => ({
        type: 'Feature',
        properties: { id: edge.id },
        geometry: { type: 'LineString', coordinates: lineCoordinates(edge) },
      })),
  }
}

/**
 * Diferencia exacta entre dos mapas de niveles (ausente = Nivel 1): devuelve
 * `[id, nivelNuevo]` para cada tramo cuyo nivel efectivo cambió.
 */
export function diffEdgeLevels(
  prev: ReadonlyMap<EdgeId, FloodLevel>,
  next: ReadonlyMap<EdgeId, FloodLevel>,
): Array<[EdgeId, FloodLevel]> {
  const changes: Array<[EdgeId, FloodLevel]> = []
  for (const [id, level] of next) {
    if (normalizeLevel(prev.get(id)) !== normalizeLevel(level)) {
      changes.push([id, normalizeLevel(level)])
    }
  }
  for (const [id, level] of prev) {
    if (!next.has(id) && normalizeLevel(level) !== 1) {
      changes.push([id, 1])
    }
  }
  return changes
}
