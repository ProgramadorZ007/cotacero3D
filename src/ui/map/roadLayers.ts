/**
 * Capas de vías, rutas, motobombas, zonas y bloqueos del mapa: GeoJSON y estilo como
 * funciones puras (sin MapLibre en tiempo de ejecución, solo tipos).
 */
import type { ExpressionSpecification } from 'maplibre-gl'
import type { FeatureCollection, LineString, Polygon } from 'geojson'
import type {
  EdgeId,
  FloodLevel,
  LngLat,
  PumpPlacement,
  RoadEdge,
} from '../../types/domain'
import { circlePolygon, CRITICAL_ZONES } from '../lib/criticalZones'
import { levelPresentation } from '../lib/levels'

export const ROADS_SOURCE_ID = 'vias'
export const ROADS_GLOW_LAYER_ID = 'vias-brillo'
export const ROADS_LAYER_ID = 'vias-nivel'
export const BLOCKED_SOURCE_ID = 'bloqueos'
export const BLOCKED_LAYER_ID = 'bloqueos-reporte'
export const DIRECT_ROUTE_SOURCE_ID = 'ruta-directa'
export const DIRECT_ROUTE_LAYER_ID = 'ruta-directa'
export const ROUTE_SOURCE_ID = 'ruta'
export const ROUTE_CASING_LAYER_ID = 'ruta-borde'
export const ROUTE_LAYER_ID = 'ruta-segura'
export const PUMP_HALOS_SOURCE_ID = 'motobombas-halo'
export const PUMP_HALOS_LAYER_ID = 'motobombas-halo'
export const ZONES_SOURCE_ID = 'zonas-criticas'
export const ZONES_FILL_LAYER_ID = 'zonas-criticas-relleno'
export const ZONES_LINE_LAYER_ID = 'zonas-criticas-borde'
export const GRID_SOURCE_ID = 'cuadricula-local'
export const GRID_LAYER_ID = 'cuadricula-local'

/** Cyan de rutas seguras y motobombas activas (ui-design.md). */
export const ACTIVE_ROUTE_COLOR = '#06B6D4'
export const PUMP_COLOR = ACTIVE_ROUTE_COLOR
/** Crimson de bloqueos y de la vía directa inviable. */
export const BLOCKED_COLOR = '#EF4444'

/** Normaliza un nivel desconocido a Nivel 1. */
function normalizeLevel(level: FloodLevel | undefined): FloodLevel {
  return level === 2 || level === 3 ? level : 1
}

/** Color del tramo por nivel; ausente equivale a Nivel 1. */
export function roadColor(level: FloodLevel | undefined): string {
  return levelPresentation(normalizeLevel(level)).colorHex
}

/** Opacidad del tramo por nivel: Nivel 1 discreto, Nivel 2 y 3 dominantes. */
export function roadOpacity(level: FloodLevel | undefined): number {
  const l = normalizeLevel(level)
  return l === 1 ? 0.28 : l === 2 ? 0.95 : 1
}

/** Ancho (px) del tramo por nivel. */
export function roadWidth(level: FloodLevel | undefined): number {
  const l = normalizeLevel(level)
  return l === 1 ? 1.2 : l === 2 ? 4 : 5.5
}

const LEVEL_STATE: ExpressionSpecification = ['coalesce', ['feature-state', 'level'], 1]

/** `line-color` según `feature-state.level`; sin estado, Nivel 1. */
export const roadColorExpr: ExpressionSpecification = [
  'match', LEVEL_STATE, 2, roadColor(2), 3, roadColor(3), roadColor(1),
]

/** `line-opacity` según `feature-state.level`. */
export const roadOpacityExpr: ExpressionSpecification = [
  'match', LEVEL_STATE, 2, roadOpacity(2), 3, roadOpacity(3), roadOpacity(1),
]

/** `line-width` según `feature-state.level`. */
export const roadWidthExpr: ExpressionSpecification = [
  'match', LEVEL_STATE, 2, roadWidth(2), 3, roadWidth(3), roadWidth(1),
]

/** Halo difuso solo en Nivel 2 y 3. */
export const roadGlowOpacityExpr: ExpressionSpecification = ['match', LEVEL_STATE, 2, 0.35, 3, 0.5, 0]
export const roadGlowWidthExpr: ExpressionSpecification = ['match', LEVEL_STATE, 2, 12, 3, 16, 0]

function lineCoordinates(geometry: readonly LngLat[]): number[][] {
  return geometry.map(([lng, lat]) => [lng, lat])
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
      geometry: { type: 'LineString', coordinates: lineCoordinates(edge.geometry) },
    })),
  }
}

/** Una línea con la geometría dada; vacía si tiene menos de 2 puntos. */
export function lineFeatureCollection(geometry: readonly LngLat[] | undefined): FeatureCollection<LineString> {
  if (!geometry || geometry.length < 2) return { type: 'FeatureCollection', features: [] }
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: lineCoordinates(geometry) } },
    ],
  }
}

/** Halo del radio de influencia estimado de cada motobomba. */
export function pumpHalosFeatureCollection(pumps: readonly PumpPlacement[]): FeatureCollection<Polygon> {
  return {
    type: 'FeatureCollection',
    features: pumps.map((pump) => ({
      type: 'Feature',
      properties: { id: pump.id },
      geometry: { type: 'Polygon', coordinates: [circlePolygon(pump.position, Math.max(60, pump.radiusM))] },
    })),
  }
}

/** Halos de las 5 zonas críticas de referencia. */
export function zonesFeatureCollection(): FeatureCollection<Polygon, { name: string }> {
  return {
    type: 'FeatureCollection',
    features: CRITICAL_ZONES.map((zone) => ({
      type: 'Feature',
      properties: { name: zone.name },
      geometry: { type: 'Polygon', coordinates: [circlePolygon(zone.center, zone.radiusM)] },
    })),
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
        geometry: { type: 'LineString', coordinates: lineCoordinates(edge.geometry) },
      })),
  }
}

/** Perímetro y cuadrícula (cada ~500 m) del área de la red, para el estilo sin conexión. */
export function gridFeatureCollection(edges: readonly RoadEdge[]): FeatureCollection<LineString> {
  if (edges.length === 0) return { type: 'FeatureCollection', features: [] }
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const edge of edges) {
    for (const [lng, lat] of edge.geometry) {
      if (lng < west) west = lng
      if (lng > east) east = lng
      if (lat < south) south = lat
      if (lat > north) north = lat
    }
  }
  const step = 0.0045 // ~500 m
  const features: FeatureCollection<LineString>['features'] = []
  for (let lng = Math.ceil(west / step) * step; lng < east; lng += step) {
    features.push({ type: 'Feature', properties: { kind: 'cuadricula' }, geometry: { type: 'LineString', coordinates: [[lng, south], [lng, north]] } })
  }
  for (let lat = Math.ceil(south / step) * step; lat < north; lat += step) {
    features.push({ type: 'Feature', properties: { kind: 'cuadricula' }, geometry: { type: 'LineString', coordinates: [[west, lat], [east, lat]] } })
  }
  features.push({
    type: 'Feature',
    properties: { kind: 'perimetro' },
    geometry: { type: 'LineString', coordinates: [[west, south], [east, south], [east, north], [west, north], [west, south]] },
  })
  return { type: 'FeatureCollection', features }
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
