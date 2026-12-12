import { useEffect, useRef } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { EdgeId, FloodLevel } from '../../types/domain'
import { useSnapshot, useViewer } from '../state/ViewerProvider'
import { BUILDINGS_LAYER_ID } from './useBuildingsLayer'
import type { UseMapLibreResult } from './useMapLibre'
import {
  BLOCKED_COLOR,
  BLOCKED_LAYER_ID,
  BLOCKED_SOURCE_ID,
  PUMP_COLOR,
  PUMPS_LAYER_ID,
  PUMPS_SOURCE_ID,
  ROADS_LAYER_ID,
  ROADS_SOURCE_ID,
  ROUTE_LAYER_ID,
  ROUTE_SOURCE_ID,
  blockedFeatureCollection,
  diffEdgeLevels,
  pumpsFeatureCollection,
  roadColorExpr,
  roadOpacityExpr,
  roadWidthExpr,
  roadsFeatureCollection,
  routeFeatureCollection,
} from './roadLayers'

export const PUMPS_RANK_LAYER_ID = 'motobombas-rank'

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

/** Capas añadidas por este hook, de abajo hacia arriba. */
const LAYER_IDS = [
  ROADS_LAYER_ID,
  BLOCKED_LAYER_ID,
  ROUTE_LAYER_ID,
  PUMPS_LAYER_ID,
  PUMPS_RANK_LAYER_ID,
] as const
const SOURCE_IDS = [ROADS_SOURCE_ID, BLOCKED_SOURCE_ID, ROUTE_SOURCE_ID, PUMPS_SOURCE_ID] as const

function setSourceData(map: MapLibreMap, id: string, data: GeoJSON.FeatureCollection): void {
  const source = map.getSource(id) as GeoJSONSource | undefined
  source?.setData(data)
}

/** Mantiene las capas propias por encima de la Capa_Edificios (que se añade tras una carga asíncrona). */
function keepAboveBuildings(map: MapLibreMap): void {
  if (!map.getLayer(BUILDINGS_LAYER_ID)) return
  const layers = map.getStyle().layers
  const buildingsIndex = layers.findIndex((l) => l.id === BUILDINGS_LAYER_ID)
  const firstOwn = layers.findIndex((l) => (LAYER_IDS as readonly string[]).includes(l.id))
  if (firstOwn === -1 || firstOwn > buildingsIndex) return
  for (const id of LAYER_IDS) map.moveLayer(id)
}

/**
 * Añade, tras `load` y después de la Capa_Edificios, las capas de vías, bloqueos
 * por reporte, ruta de ambulancia y motobombas, y las mantiene sincronizadas con
 * el Snapshot. Los niveles usan `setFeatureState`; el resto, `setData`.
 */
export function useEngineLayers({ map, loaded }: UseMapLibreResult): void {
  const snapshot = useSnapshot()
  const { network, reportBlockedEdgeIds } = useViewer()
  const edges = network.edges
  const prevLevels = useRef<ReadonlyMap<EdgeId, FloodLevel>>(new Map())

  useEffect(() => {
    if (map === null || !loaded) return
    prevLevels.current = new Map()

    map.addSource(ROADS_SOURCE_ID, {
      type: 'geojson',
      data: roadsFeatureCollection(edges),
      promoteId: 'id',
    })
    map.addSource(BLOCKED_SOURCE_ID, { type: 'geojson', data: EMPTY })
    map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data: EMPTY })
    map.addSource(PUMPS_SOURCE_ID, { type: 'geojson', data: EMPTY })

    map.addLayer({
      id: ROADS_LAYER_ID,
      type: 'line',
      source: ROADS_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': roadColorExpr,
        'line-opacity': roadOpacityExpr,
        'line-width': roadWidthExpr,
      },
    })
    map.addLayer({
      id: BLOCKED_LAYER_ID,
      type: 'line',
      source: BLOCKED_SOURCE_ID,
      paint: {
        'line-color': BLOCKED_COLOR,
        'line-width': 5,
        'line-dasharray': [2, 2],
      },
    })
    map.addLayer({
      id: ROUTE_LAYER_ID,
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': PUMP_COLOR, 'line-width': 5 },
    })
    map.addLayer({
      id: PUMPS_LAYER_ID,
      type: 'circle',
      source: PUMPS_SOURCE_ID,
      paint: {
        'circle-color': PUMP_COLOR,
        'circle-radius': 10,
        'circle-stroke-color': '#020617',
        'circle-stroke-width': 2,
      },
    })
    map.addLayer({
      id: PUMPS_RANK_LAYER_ID,
      type: 'symbol',
      source: PUMPS_SOURCE_ID,
      layout: {
        'text-field': ['to-string', ['get', 'rank']],
        'text-size': 12,
        'text-font': ['Noto Sans Bold'],
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#020617' },
    })

    const onStyleData = () => keepAboveBuildings(map)
    map.on('styledata', onStyleData)
    keepAboveBuildings(map)

    return () => {
      try {
        map.off('styledata', onStyleData)
        for (const id of LAYER_IDS) if (map.getLayer(id)) map.removeLayer(id)
        for (const id of SOURCE_IDS) if (map.getSource(id)) map.removeSource(id)
      } catch {
        // El mapa ya fue destruido (map.remove()); nada que limpiar.
      }
    }
  }, [map, loaded, edges])

  // Niveles por tramo: solo los tramos que cambiaron respecto al Snapshot anterior.
  useEffect(() => {
    if (map === null || !loaded || !map.getSource(ROADS_SOURCE_ID)) return
    for (const [id, level] of diffEdgeLevels(prevLevels.current, snapshot.edgeLevels)) {
      map.setFeatureState({ source: ROADS_SOURCE_ID, id }, { level })
    }
    prevLevels.current = snapshot.edgeLevels
  }, [map, loaded, edges, snapshot.edgeLevels])

  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, ROUTE_SOURCE_ID, routeFeatureCollection(snapshot.ambulanceRoute))
  }, [map, loaded, edges, snapshot.ambulanceRoute])

  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, PUMPS_SOURCE_ID, pumpsFeatureCollection(snapshot.pumps))
  }, [map, loaded, edges, snapshot.pumps])

  useEffect(() => {
    if (map === null || !loaded) return
    setSourceData(map, BLOCKED_SOURCE_ID, blockedFeatureCollection(edges, reportBlockedEdgeIds))
  }, [map, loaded, edges, reportBlockedEdgeIds])
}
