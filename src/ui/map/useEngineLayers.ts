import { useEffect, useRef } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { EdgeId, FloodLevel, PumpPlacement } from '../../types/domain'
import { useSnapshot, useViewer } from '../state/ViewerProvider'
import { BUILDINGS_LAYER_ID } from './useBuildingsLayer'
import type { UseMapLibreResult } from './useMapLibre'
import {
  ACTIVE_ROUTE_COLOR,
  BLOCKED_COLOR,
  BLOCKED_LAYER_ID,
  BLOCKED_SOURCE_ID,
  DIRECT_ROUTE_LAYER_ID,
  DIRECT_ROUTE_SOURCE_ID,
  GRID_LAYER_ID,
  GRID_SOURCE_ID,
  PUMP_COLOR,
  PUMP_HALOS_LAYER_ID,
  PUMP_HALOS_SOURCE_ID,
  ROADS_GLOW_LAYER_ID,
  ROADS_LAYER_ID,
  ROADS_SOURCE_ID,
  ROUTE_CASING_LAYER_ID,
  ROUTE_LAYER_ID,
  ROUTE_SOURCE_ID,
  ZONES_FILL_LAYER_ID,
  ZONES_LINE_LAYER_ID,
  ZONES_SOURCE_ID,
  blockedFeatureCollection,
  diffEdgeLevels,
  gridFeatureCollection,
  lineFeatureCollection,
  pumpHalosFeatureCollection,
  roadColorExpr,
  roadGlowOpacityExpr,
  roadGlowWidthExpr,
  roadOpacityExpr,
  roadWidthExpr,
  roadsFeatureCollection,
  zonesFeatureCollection,
} from './roadLayers'

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const NO_PUMPS: readonly PumpPlacement[] = []

/** Capas propias, de abajo hacia arriba. */
const LAYER_IDS = [
  GRID_LAYER_ID,
  ZONES_FILL_LAYER_ID,
  ZONES_LINE_LAYER_ID,
  ROADS_GLOW_LAYER_ID,
  ROADS_LAYER_ID,
  PUMP_HALOS_LAYER_ID,
  BLOCKED_LAYER_ID,
  DIRECT_ROUTE_LAYER_ID,
  ROUTE_CASING_LAYER_ID,
  ROUTE_LAYER_ID,
] as const
const SOURCE_IDS = [
  GRID_SOURCE_ID,
  ZONES_SOURCE_ID,
  ROADS_SOURCE_ID,
  PUMP_HALOS_SOURCE_ID,
  BLOCKED_SOURCE_ID,
  DIRECT_ROUTE_SOURCE_ID,
  ROUTE_SOURCE_ID,
] as const

function setSourceData(map: MapLibreMap, id: string, data: FeatureCollection): void {
  const source = map.getSource(id) as GeoJSONSource | undefined
  source?.setData(data)
}

/** Mantiene las capas de inundación y rutas por encima de los edificios 3D. */
function keepAboveBuildings(map: MapLibreMap): void {
  if (!map.getLayer(BUILDINGS_LAYER_ID)) return
  const layers = map.getStyle().layers
  const buildingsIndex = layers.findIndex((l) => l.id === BUILDINGS_LAYER_ID)
  const firstOwn = layers.findIndex((l) => (LAYER_IDS as readonly string[]).includes(l.id))
  if (firstOwn === -1 || firstOwn > buildingsIndex) return
  for (const id of LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id)
}

/**
 * Añade las capas de vías por nivel, zonas críticas, halos de motobombas, bloqueos por
 * reporte, vía directa inviable y ruta segura, y las sincroniza con el Snapshot.
 * Los niveles usan `setFeatureState`; el resto, `setData`.
 */
export function useEngineLayers({ map, loaded }: UseMapLibreResult): void {
  const snapshot = useSnapshot()
  const { network, reportBlockedEdgeIds, state, basemapMode } = useViewer()
  const edges = network.edges
  const prevLevels = useRef<ReadonlyMap<EdgeId, FloodLevel>>(new Map())

  useEffect(() => {
    if (map === null || !loaded) return
    prevLevels.current = new Map()

    map.addSource(GRID_SOURCE_ID, { type: 'geojson', data: EMPTY })
    map.addSource(ZONES_SOURCE_ID, { type: 'geojson', data: zonesFeatureCollection() })
    map.addSource(ROADS_SOURCE_ID, { type: 'geojson', data: roadsFeatureCollection(edges), promoteId: 'id' })
    map.addSource(PUMP_HALOS_SOURCE_ID, { type: 'geojson', data: EMPTY })
    map.addSource(BLOCKED_SOURCE_ID, { type: 'geojson', data: EMPTY })
    map.addSource(DIRECT_ROUTE_SOURCE_ID, { type: 'geojson', data: EMPTY })
    map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data: EMPTY })

    map.addLayer({
      id: GRID_LAYER_ID,
      type: 'line',
      source: GRID_SOURCE_ID,
      paint: {
        'line-color': ['match', ['get', 'kind'], 'perimetro', '#334155', '#1e293b'],
        'line-width': ['match', ['get', 'kind'], 'perimetro', 1.5, 0.6],
        'line-opacity': 0.8,
      },
    })
    map.addLayer({
      id: ZONES_FILL_LAYER_ID,
      type: 'fill',
      source: ZONES_SOURCE_ID,
      paint: { 'fill-color': '#EF4444', 'fill-opacity': 0.07 },
    })
    map.addLayer({
      id: ZONES_LINE_LAYER_ID,
      type: 'line',
      source: ZONES_SOURCE_ID,
      paint: { 'line-color': '#F87171', 'line-width': 1, 'line-opacity': 0.45, 'line-dasharray': [3, 3] },
    })
    map.addLayer({
      id: ROADS_GLOW_LAYER_ID,
      type: 'line',
      source: ROADS_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': roadColorExpr,
        'line-opacity': roadGlowOpacityExpr,
        'line-width': roadGlowWidthExpr,
        'line-blur': 6,
      },
    })
    map.addLayer({
      id: ROADS_LAYER_ID,
      type: 'line',
      source: ROADS_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': roadColorExpr, 'line-opacity': roadOpacityExpr, 'line-width': roadWidthExpr },
    })
    map.addLayer({
      id: PUMP_HALOS_LAYER_ID,
      type: 'fill',
      source: PUMP_HALOS_SOURCE_ID,
      paint: { 'fill-color': PUMP_COLOR, 'fill-opacity': 0.18, 'fill-outline-color': PUMP_COLOR },
    })
    map.addLayer({
      id: BLOCKED_LAYER_ID,
      type: 'line',
      source: BLOCKED_SOURCE_ID,
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': BLOCKED_COLOR, 'line-width': 7, 'line-opacity': 0.95 },
    })
    map.addLayer({
      id: DIRECT_ROUTE_LAYER_ID,
      type: 'line',
      source: DIRECT_ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': BLOCKED_COLOR, 'line-width': 3, 'line-opacity': 0.9, 'line-dasharray': [2, 2] },
    })
    map.addLayer({
      id: ROUTE_CASING_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#020617', 'line-width': 9, 'line-opacity': 0.85 },
    })
    map.addLayer({
      id: ROUTE_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ACTIVE_ROUTE_COLOR, 'line-width': 5.5 },
    })

    const onStyleData = () => keepAboveBuildings(map)
    map.on('styledata', onStyleData)
    keepAboveBuildings(map)

    return () => {
      try {
        map.off('styledata', onStyleData)
        for (const id of [...LAYER_IDS].reverse()) if (map.getLayer(id)) map.removeLayer(id)
        for (const id of SOURCE_IDS) if (map.getSource(id)) map.removeSource(id)
      } catch {
        // El mapa ya fue destruido (map.remove()); nada que limpiar.
      }
    }
  }, [map, loaded, edges])

  // Cuadrícula y perímetro solo con el estilo local sin conexión.
  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, GRID_SOURCE_ID, basemapMode === 'local' ? gridFeatureCollection(edges) : EMPTY)
  }, [map, loaded, edges, basemapMode])

  // Niveles por tramo (con o sin motobombas): solo los tramos que cambiaron.
  const levels = state.showPumps ? snapshot.edgeLevels : (snapshot.edgeLevelsBefore ?? snapshot.edgeLevels)
  useEffect(() => {
    if (map === null || !loaded || !map.getSource(ROADS_SOURCE_ID)) return
    for (const [id, level] of diffEdgeLevels(prevLevels.current, levels)) {
      map.setFeatureState({ source: ROADS_SOURCE_ID, id }, { level })
    }
    prevLevels.current = levels
  }, [map, loaded, edges, levels])

  // Rutas: la segura (cian sólida) y la directa solo si cruza Nivel 3 o bloqueos (roja punteada).
  const route = snapshot.tacticalRoute ?? null
  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, ROUTE_SOURCE_ID, lineFeatureCollection(route?.found ? route.safeGeometry : undefined))
    setSourceData(
      map,
      DIRECT_ROUTE_SOURCE_ID,
      lineFeatureCollection(route?.directBlocked ? route.directGeometry : undefined),
    )
  }, [map, loaded, edges, route])

  // El despliegue de motobombas es información operativa: solo en la vista Operador.
  const pumps = state.showPumps && state.view === 'operador' ? snapshot.pumps : NO_PUMPS
  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, PUMP_HALOS_SOURCE_ID, pumpHalosFeatureCollection(pumps))
  }, [map, loaded, edges, pumps])

  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, BLOCKED_SOURCE_ID, blockedFeatureCollection(edges, reportBlockedEdgeIds))
  }, [map, loaded, edges, reportBlockedEdgeIds])
}
