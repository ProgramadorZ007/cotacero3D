import { useEffect, useState } from 'react'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  MapGeoJSONFeature,
  MapMouseEvent,
} from 'maplibre-gl'
import { colorExpr, heightExpr } from '../lib/buildingStyle'
import { useViewer } from '../state/ViewerProvider'
import type { UseMapLibreResult } from './useMapLibre'

export const BUILDINGS_URL = '/data/edificios-chiclayo.geojson'
export const BUILDINGS_SOURCE_ID = 'edificios'
export const BUILDINGS_LAYER_ID = 'edificios-3d'

export interface HospitalHover {
  name: string
  x: number
  y: number
}

function isFeatureCollection(value: unknown): value is GeoJSON.FeatureCollection {
  if (typeof value !== 'object' || value === null) return false
  const v = value as { type?: unknown; features?: unknown }
  return v.type === 'FeatureCollection' && Array.isArray(v.features)
}

/** Nombre del hospital bajo el cursor, o `null` si no aplica. */
function hospitalName(features: readonly MapGeoJSONFeature[] | undefined): string | null {
  const props = features?.[0]?.properties as
    | { isHospital?: unknown; name?: unknown }
    | undefined
  if (props === undefined || props.isHospital !== true) return null
  return typeof props.name === 'string' && props.name.trim() !== '' ? props.name : null
}

/**
 * Carga el GeoJSON de edificios al estar el mapa cargado y añade la capa 3D.
 * Si la carga falla, no añade la capa y marca `buildingsError`.
 * Devuelve el hospital bajo el cursor (solo si tiene `name`).
 */
export function useBuildingsLayer({ map, loaded }: UseMapLibreResult): HospitalHover | null {
  const { setBuildingsError } = useViewer()
  const [hover, setHover] = useState<HospitalHover | null>(null)

  useEffect(() => {
    if (map === null || !loaded) return

    const controller = new AbortController()
    let added = false

    const onMove = (ev: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
      const name = hospitalName(ev.features)
      if (name === null) {
        setHover(null)
        return
      }
      map.getCanvas().style.cursor = 'pointer'
      setHover({ name, x: ev.point.x, y: ev.point.y })
    }
    const onLeave = () => {
      map.getCanvas().style.cursor = ''
      setHover(null)
    }

    const load = async () => {
      try {
        const response = await fetch(BUILDINGS_URL, { signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data: unknown = await response.json()
        if (!isFeatureCollection(data)) throw new Error('No es una FeatureCollection')
        if (controller.signal.aborted) return

        map.addSource(BUILDINGS_SOURCE_ID, { type: 'geojson', data })
        map.addLayer({
          id: BUILDINGS_LAYER_ID,
          type: 'fill-extrusion',
          source: BUILDINGS_SOURCE_ID,
          paint: {
            'fill-extrusion-height': heightExpr as unknown as ExpressionSpecification,
            'fill-extrusion-color': colorExpr as unknown as ExpressionSpecification,
            'fill-extrusion-opacity': 0.9,
          },
        })
        added = true
        map.on('mousemove', BUILDINGS_LAYER_ID, onMove)
        map.on('mouseleave', BUILDINGS_LAYER_ID, onLeave)
        setBuildingsError(false)
      } catch (e) {
        if (controller.signal.aborted) return
        if (e instanceof DOMException && e.name === 'AbortError') return
        setBuildingsError(true)
      }
    }
    void load()

    return () => {
      controller.abort()
      if (!added) return
      try {
        map.off('mousemove', BUILDINGS_LAYER_ID, onMove)
        map.off('mouseleave', BUILDINGS_LAYER_ID, onLeave)
        if (map.getLayer(BUILDINGS_LAYER_ID)) map.removeLayer(BUILDINGS_LAYER_ID)
        if (map.getSource(BUILDINGS_SOURCE_ID) as GeoJSONSource | undefined) {
          map.removeSource(BUILDINGS_SOURCE_ID)
        }
      } catch {
        // El mapa ya fue destruido (map.remove()); nada que limpiar.
      }
    }
  }, [map, loaded, setBuildingsError])

  return map === null || !loaded ? null : hover
}
