import { useEffect, useRef } from 'react'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapMouseEvent } from 'maplibre-gl'
import { Crosshair, X } from 'lucide-react'
import { useViewer } from '../state/ViewerProvider'
import type { PickMode } from '../state/viewerState'
import { useBuildingsLayer } from './useBuildingsLayer'
import { useEngineLayers } from './useEngineLayers'
import { useMapLibre, type UseMapLibreResult } from './useMapLibre'
import { useMapMarkers } from './useMapMarkers'

const PICK_HINT: Readonly<Record<Exclude<PickMode, 'ninguno'>, string>> = {
  reporte: 'Toca el mapa para fijar el punto del reporte',
  origen: 'Toca el mapa para fijar el origen (A)',
  destino: 'Toca el mapa para fijar el destino (B)',
}

/** Un clic en el mapa fija el punto pendiente (reporte, origen o destino). */
function useMapPicking({ map, loaded }: UseMapLibreResult): void {
  const { state, dispatch } = useViewer()
  const { pickMode } = state
  useEffect(() => {
    if (map === null || !loaded || pickMode === 'ninguno') return
    const canvas = map.getCanvas()
    canvas.style.cursor = 'crosshair'
    const onClick = (e: MapMouseEvent) => dispatch({ type: 'mapPick', position: [e.lngLat.lng, e.lngLat.lat] })
    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
      canvas.style.cursor = ''
    }
  }, [map, loaded, pickMode, dispatch])
}

/** Lienzo del mapa 3D: ocupa todo su contenedor (la columna del mapa). */
export function MapCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const result = useMapLibre(containerRef)
  useBuildingsLayer(result)
  useEngineLayers(result)
  useMapMarkers(result)
  useMapPicking(result)
  const { state, dispatch } = useViewer()
  const { pickMode } = state

  return (
    <div className="absolute inset-0">
      {/* h-full/w-full y no `absolute inset-0`: maplibre-gl.css fija `.maplibregl-map { position: relative }`
          fuera de capas y gana a las utilidades de Tailwind v4 (@layer), dejando el contenedor en 0 px de alto. */}
      <div ref={containerRef} className="h-full w-full bg-[#0b1220]" data-testid="map-container" />
      {result.error !== null && (
        <div
          role="alert"
          className="absolute left-1/2 top-1/2 z-10 max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-800 bg-slate-950/95 p-4 text-sm text-slate-100 shadow-2xl"
        >
          <p className="font-semibold">No se pudo iniciar el mapa 3D</p>
          <p className="mt-1 text-slate-300">Causa: {result.error}. Los paneles siguen funcionando.</p>
        </div>
      )}
      {pickMode !== 'ninguno' && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex justify-center px-3 md:top-3">
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-cyan-500/60 bg-slate-950/95 py-1 pl-3 pr-1 text-sm text-cyan-200 shadow-2xl"
          >
            <Crosshair aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{PICK_HINT[pickMode]}</span>
            {pickMode !== 'reporte' && (
              <button
                type="button"
                aria-label="Cancelar selección en el mapa"
                onClick={() => dispatch({ type: 'setPickMode', pickMode: 'ninguno' })}
                className="flex size-9 items-center justify-center rounded-full text-slate-300 hover:bg-slate-800"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
