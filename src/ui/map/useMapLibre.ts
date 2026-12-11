import { useEffect, useState, type RefObject } from 'react'
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useViewer } from '../state/ViewerProvider'

// El worker por defecto se resuelve relativo a import.meta.url y falla tras el pre-bundling de Vite.
setWorkerUrl(workerUrl)

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'
export const MAP_CENTER: [number, number] = [-79.8409, -6.7714]
export const MAP_ZOOM = 15
export const MAP_PITCH = 55
export const MAP_BEARING = -15

export interface UseMapLibreResult {
  /** Instancia del mapa; `null` hasta crearse o si fallÃƒÂ³ la creaciÃƒÂ³n. */
  map: MapLibreMap | null
  /** `true` cuando el evento `load` ya ocurriÃƒÂ³. */
  loaded: boolean
  /** Causa resumida del fallo de inicializaciÃƒÂ³n o del estilo, si lo hubo. */
  error: string | null
}

function summarize(cause: unknown): string {
  const raw =
    cause instanceof Error
      ? cause.message
      : typeof cause === 'string'
        ? cause
        : 'causa desconocida'
  const text = raw.trim() || 'causa desconocida'
  return text.length > 160 ? `${text.slice(0, 157)}...` : text
}

export function useMapLibre(containerRef: RefObject<HTMLDivElement | null>): UseMapLibreResult {
  const { setBasemapError } = useViewer()
  const [state, setState] = useState<UseMapLibreResult>({
    map: null,
    loaded: false,
    error: null,
  })

  useEffect(() => {
    const container = containerRef.current
    if (container === null) return

    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container,
        style: MAP_STYLE_URL,
        center: MAP_CENTER,
        zoom: MAP_ZOOM,
        pitch: MAP_PITCH,
        bearing: MAP_BEARING,
      })
    } catch (e) {
      // Error de sincronizaciÃƒÂ³n con un sistema externo (WebGL); no hay alternativa a estado local.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ map: null, loaded: false, error: summarize(e) })
      setBasemapError(true)
      return
    }

    let isLoaded = false

    const onError = (ev: { error?: unknown }) => {
      if (isLoaded) return
      setState((prev) => ({ ...prev, error: summarize(ev.error) }))
      setBasemapError(true)
    }

    const onLoad = () => {
      isLoaded = true
      const layers = map.getStyle()?.layers ?? []
      for (const layer of layers) {
        if (layer.type === 'fill-extrusion') {
          map.setLayoutProperty(layer.id, 'visibility', 'none')
        }
      }
      setState((prev) => ({ ...prev, loaded: true }))
    }

    map.on('error', onError)
    map.on('load', onLoad)
    setState({ map, loaded: false, error: null })

    const observer = new ResizeObserver(() => map.resize())
    observer.observe(container)

    return () => {
      observer.disconnect()
      map.off('error', onError)
      map.off('load', onLoad)
      map.remove()
    }
  }, [containerRef, setBasemapError])

  return state
}
