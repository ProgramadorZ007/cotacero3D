import { useEffect, useMemo } from 'react'
import type { GeoJSONSource } from 'maplibre-gl'
import { buildingColorExpr, buildingHeightExpr, buildingsFeatureCollection } from '../lib/buildingStyle'
import { useViewer } from '../state/ViewerProvider'
import type { UseMapLibreResult } from './useMapLibre'

export const BUILDINGS_SOURCE_ID = 'edificios'
export const BUILDINGS_LAYER_ID = 'edificios-3d'

/**
 * Capa `fill-extrusion` con los edificios reales de OSM del dataset. No hace peticiones
 * de red: los datos ya vienen en `chiclayo-base.json`, así que también funciona sin conexión.
 */
export function useBuildingsLayer({ map, loaded }: UseMapLibreResult): void {
  const { buildings, healthFacilities } = useViewer()
  const data = useMemo(
    () => buildingsFeatureCollection(buildings, healthFacilities),
    [buildings, healthFacilities],
  )

  useEffect(() => {
    if (map === null || !loaded) return
    map.addSource(BUILDINGS_SOURCE_ID, { type: 'geojson', data })
    map.addLayer({
      id: BUILDINGS_LAYER_ID,
      type: 'fill-extrusion',
      source: BUILDINGS_SOURCE_ID,
      paint: {
        'fill-extrusion-height': buildingHeightExpr,
        'fill-extrusion-base': 0,
        'fill-extrusion-color': buildingColorExpr,
        'fill-extrusion-opacity': 0.72,
        'fill-extrusion-vertical-gradient': true,
      },
    })
    return () => {
      try {
        if (map.getLayer(BUILDINGS_LAYER_ID)) map.removeLayer(BUILDINGS_LAYER_ID)
        if (map.getSource(BUILDINGS_SOURCE_ID) as GeoJSONSource | undefined) map.removeSource(BUILDINGS_SOURCE_ID)
      } catch {
        // El mapa ya fue destruido (map.remove()); nada que limpiar.
      }
    }
  }, [map, loaded, data])
}
