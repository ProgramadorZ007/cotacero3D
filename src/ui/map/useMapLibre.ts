import { useEffect, useState, type RefObject } from 'react'
import { AttributionControl, Map as MapLibreMap, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useViewer } from '../state/ViewerProvider'

// El worker por defecto se resuelve relativo a import.meta.url y falla tras el pre-bundling de Vite.
setWorkerUrl(workerUrl)

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'
/** Si el estilo en línea no responde en este plazo, se usa el estilo local. */
export const STYLE_TIMEOUT_MS = 6000
/** Encuadre del corredor Av. Elvira García – H. Las Mercedes – Bolognesi – Sáenz Peña. */
export const MAP_CENTER: [number, number] = [-79.8428, -6.7738]
export const MAP_ZOOM = 14.7
export const MAP_PITCH = 50
export const MAP_BEARING = -12

/** Fondo del estilo local sin conexión. */
export const OFFLINE_BACKGROUND = '#0b1220'

/** Estilo mínimo en memoria: no pide tiles, fuentes ni sprites a la red. */
export const OFFLINE_STYLE: StyleSpecification = {
  version: 8,
  name: 'CotaCero sin conexión',
  sources: {},
  layers: [
    { id: 'fondo-local', type: 'background', paint: { 'background-color': OFFLINE_BACKGROUND } },
  ],
}

export interface UseMapLibreResult {
  /** Instancia del mapa; `null` hasta crearse o si falló la creación. */
  map: MapLibreMap | null
  /** `true` cuando el evento `load` ya ocurrió. */
  loaded: boolean
  /** Causa resumida si no se pudo crear el mapa (WebGL); `null` si no hubo fallo. */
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

function isStyle(value: unknown): value is StyleSpecification {
  if (typeof value !== 'object' || value === null) return false
  const v = value as { version?: unknown; layers?: unknown; sources?: unknown }
  return v.version === 8 && Array.isArray(v.layers) && typeof v.sources === 'object'
}

/** Estilo en línea si responde a tiempo; si no, `null` (se usa el estilo local). */
async function fetchOnlineStyle(signal: AbortSignal): Promise<StyleSpecification | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), STYLE_TIMEOUT_MS)
  const onAbort = () => timeout.abort()
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    const response = await fetch(MAP_STYLE_URL, { signal: timeout.signal })
    if (!response.ok) return null
    const json: unknown = await response.json()
    return isStyle(json) ? json : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
  }
}

export function useMapLibre(containerRef: RefObject<HTMLDivElement | null>): UseMapLibreResult {
  const { setBasemapMode } = useViewer()
  const [state, setState] = useState<UseMapLibreResult>({ map: null, loaded: false, error: null })

  useEffect(() => {
    const container = containerRef.current
    if (container === null) return
    const controller = new AbortController()
    let map: MapLibreMap | null = null
    let observer: ResizeObserver | null = null

    void (async () => {
      const online = await fetchOnlineStyle(controller.signal)
      if (controller.signal.aborted) return
      setBasemapMode(online ? 'en-linea' : 'local')
      try {
        map = new MapLibreMap({
          container,
          style: online ?? OFFLINE_STYLE,
          center: MAP_CENTER,
          zoom: MAP_ZOOM,
          pitch: MAP_PITCH,
          bearing: MAP_BEARING,
          attributionControl: false,
        })
        // Arriba a la derecha: abajo la tapan la timeline (escritorio) y el panel inferior (móvil).
        map.addControl(new AttributionControl({ compact: true }), 'top-right')
      } catch (e) {
        setState({ map: null, loaded: false, error: summarize(e) })
        return
      }
      const created = map
      // Móvil: la hoja inferior cubre ~55 % del mapa; el corredor se centra en la parte visible.
      if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches) {
        created.setPadding({ top: 0, right: 0, left: 0, bottom: Math.round(container.clientHeight * 0.55) })
        // Atribución plegada (botón ⓘ): desplegada taparía la leyenda en 390 px. MapLibre la abre
        // en la primera actualización del estilo, por eso se pliega tras `load`.
        created.once('load', () => {
          const attrib = container.querySelector('.maplibregl-ctrl-attrib')
          attrib?.classList.remove('maplibregl-compact-show')
          attrib?.removeAttribute('open')
        })
      }
      created.on('load', () => {
        // Los edificios del estilo base se ocultan: se dibujan los de OSM del dataset.
        for (const layer of created.getStyle()?.layers ?? []) {
          if (layer.type === 'fill-extrusion') created.setLayoutProperty(layer.id, 'visibility', 'none')
        }
        setState({ map: created, loaded: true, error: null })
      })
      setState({ map: created, loaded: false, error: null })
      observer = new ResizeObserver(() => created.resize())
      observer.observe(container)
    })()

    return () => {
      controller.abort()
      observer?.disconnect()
      map?.remove()
    }
  }, [containerRef, setBasemapMode])

  return state
}
