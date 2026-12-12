/**
 * Edificios 3D a partir de las huellas reales de OSM del dataset (`chiclayo-base.json`).
 * Altura: `height` de OSM, o pisos × 3 m, o 7 m si no hay dato (altura estimada).
 */
import type { ExpressionSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { Building, HealthFacility } from '../../engine/index'

/** Metros por piso usados cuando OSM solo trae `building:levels`. */
export const METERS_PER_LEVEL = 3
/** Altura estimada cuando OSM no trae altura ni pisos. */
export const DEFAULT_BUILDING_HEIGHT = 7

export interface BuildingProps {
  height: number
  isHealth: boolean
  name: string
}

/** Altura estimada en metros (siempre finita y > 0). */
export function buildingHeight(b: Pick<Building, 'heightM' | 'levels'>): number {
  if (b.heightM !== undefined && Number.isFinite(b.heightM) && b.heightM > 0) return b.heightM
  if (b.levels !== undefined && Number.isFinite(b.levels) && b.levels > 0) return b.levels * METERS_PER_LEVEL
  return DEFAULT_BUILDING_HEIGHT
}

function closedRing(footprint: Building['footprint']): number[][] {
  const ring = footprint.map(([lng, lat]) => [lng, lat])
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) ring.push([first[0], first[1]])
  return ring
}

/** FeatureCollection de extrusiones. Marca como centro de salud el edificio con el mismo id OSM. */
export function buildingsFeatureCollection(
  buildings: readonly Building[],
  facilities: readonly HealthFacility[],
): FeatureCollection<Polygon, BuildingProps> {
  const health = new Map(facilities.map((f) => [f.id, f.name ?? ''] as const))
  const features: Feature<Polygon, BuildingProps>[] = []
  for (const b of buildings) {
    const ring = closedRing(b.footprint)
    if (ring.length < 4) continue
    features.push({
      type: 'Feature',
      properties: { height: buildingHeight(b), isHealth: health.has(b.id), name: health.get(b.id) ?? '' },
      geometry: { type: 'Polygon', coordinates: [ring] },
    })
  }
  return { type: 'FeatureCollection', features }
}

/** Gradiente sutil por altura; los centros de salud en cian apagado. */
export const buildingColorExpr: ExpressionSpecification = [
  'case',
  ['==', ['get', 'isHealth'], true],
  '#0e7490',
  ['interpolate', ['linear'], ['get', 'height'], 3, '#1e293b', 12, '#2b3a55', 30, '#475569'],
]

export const buildingHeightExpr: ExpressionSpecification = ['get', 'height']
