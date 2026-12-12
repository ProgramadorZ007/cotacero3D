import { useEffect, useMemo } from 'react'
import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import type { LngLat } from '../../types/domain'
import { useTriajeStore } from '../../features/triaje/triajeStore'
import { INCIDENT_TYPE_LABELS } from '../../features/triaje/types'
import { MAP_LABEL_LANDMARKS } from '../lib/landmarks'
import { useSnapshot, useViewer } from '../state/ViewerProvider'
import type { UseMapLibreResult } from './useMapLibre'

export type MarkerKind = 'hospital' | 'hospital-aislado' | 'motobomba' | 'origen' | 'destino' | 'reporte-3' | 'reporte-2' | 'pin' | 'hito'

export interface MarkerSpec {
  key: string
  kind: MarkerKind
  position: LngLat
  text: string
  title: string
}

const BASE = 'flex items-center justify-center rounded-full font-bold tabular-nums shadow-lg select-none'

const CLASSES: Readonly<Record<MarkerKind, string>> = {
  hospital: `${BASE} size-7 border-2 border-emerald-300 bg-emerald-600 text-xs text-white`,
  'hospital-aislado': `${BASE} size-7 border-2 border-red-200 bg-red-600 text-xs text-white ring-4 ring-red-500/40 animate-pulse motion-reduce:animate-none`,
  motobomba: `${BASE} size-8 border-2 border-slate-950 bg-cyan-400 text-[11px] text-slate-950 ring-2 ring-cyan-300/60`,
  origen: `${BASE} size-8 border-2 border-white bg-slate-950 text-sm text-cyan-300 ring-2 ring-cyan-400`,
  destino: `${BASE} size-8 border-2 border-white bg-cyan-500 text-sm text-slate-950 ring-2 ring-cyan-300`,
  'reporte-3': `${BASE} size-7 border-2 border-white bg-red-600 text-sm text-white`,
  'reporte-2': `${BASE} size-7 border-2 border-white bg-amber-500 text-sm text-slate-950`,
  pin: `${BASE} size-8 border-2 border-white bg-cyan-400 text-sm text-slate-950 ring-4 ring-cyan-400/40`,
  hito: 'rounded-md border border-slate-700/80 bg-slate-950/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-200 whitespace-nowrap shadow select-none pointer-events-none',
}

function element(spec: MarkerSpec): HTMLElement {
  const el = document.createElement('div')
  el.className = CLASSES[spec.kind]
  el.textContent = spec.text
  el.title = spec.title
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', spec.title)
  el.dataset.marker = spec.kind
  return el
}

/** Sincroniza un conjunto de marcadores HTML con el mapa (se recrean si cambian). */
function useHtmlMarkers(map: MapLibreMap | null, loaded: boolean, specs: readonly MarkerSpec[]): void {
  useEffect(() => {
    if (map === null || !loaded) return
    const markers = specs.map((spec) =>
      // Los rótulos de hitos se levantan 20 px para no quedar bajo los marcadores A/B (32 px, centrados).
      new Marker({ element: element(spec), anchor: spec.kind === 'hito' ? 'bottom' : 'center', offset: spec.kind === 'hito' ? [0, -20] : [0, 0] })
        .setLngLat([spec.position[0], spec.position[1]])
        .addTo(map),
    )
    return () => {
      for (const marker of markers) marker.remove()
    }
  }, [map, loaded, specs])
}

/** Marcadores tácticos del visor. */
export function useMapMarkers({ map, loaded }: UseMapLibreResult): void {
  const snapshot = useSnapshot()
  const { state, healthFacilities } = useViewer()
  const { confirmed } = useTriajeStore()

  const hospitals = useMemo<MarkerSpec[]>(() => {
    const statuses =
      snapshot.hospitals ??
      healthFacilities
        .filter((f) => f.kind === 'hospital')
        .map((f) => ({ id: f.id, name: f.name ?? 'Hospital', position: f.position, isolated: false, connected: true }))
    // Los hospitales sin acceso ni con vías secas quedan fuera del recorte del grafo OSM:
    // no se marcan como aislados por la inundación.
    return statuses.filter((h) => h.connected).map((h): MarkerSpec => ({
      key: `h-${h.id}`,
      kind: h.isolated ? 'hospital-aislado' : 'hospital',
      position: h.position,
      text: 'H',
      title: h.isolated ? `${h.name}: sin acceso viable estimado` : `${h.name}: acceso viable estimado`,
    }))
  }, [snapshot.hospitals, healthFacilities])

  const pumps = useMemo<MarkerSpec[]>(
    () =>
      state.showPumps && state.view === 'operador'
        ? snapshot.pumps.map((p, i): MarkerSpec => ({
            key: p.id,
            kind: 'motobomba',
            position: p.position,
            text: `P${i + 1}`,
            title: `Motobomba P${i + 1}: radio de influencia estimado ${p.radiusM} m`,
          }))
        : [],
    [snapshot.pumps, state.showPumps, state.view],
  )

  const route = snapshot.tacticalRoute ?? null
  const showRoute = state.view === 'ciudadano' ? state.tab === 'mapa' : true
  const endpoints = useMemo<MarkerSpec[]>(() => {
    if (!showRoute) return []
    const origin = route?.originPoint ?? state.origin.position
    const destination = route?.destinationPoint ?? state.destination.position
    return [
      { key: 'A', kind: 'origen', position: origin, text: 'A', title: `Origen: ${state.origin.label}` },
      { key: 'B', kind: 'destino', position: destination, text: 'B', title: `Destino: ${state.destination.label}` },
    ]
  }, [route, showRoute, state.origin, state.destination])

  const reports = useMemo<MarkerSpec[]>(
    () =>
      confirmed
        .filter((r) => (r.finalLevel ?? 1) >= 2)
        .map((r): MarkerSpec => ({
          key: `r-${r.id}`,
          kind: r.finalLevel === 3 ? 'reporte-3' : 'reporte-2',
          position: r.position,
          text: '!',
          title: `Reporte confirmado: ${INCIDENT_TYPE_LABELS[r.incidentType]} · ${r.locationLabel ?? ''}`,
        })),
    [confirmed],
  )

  const pin = useMemo<MarkerSpec[]>(
    () =>
      state.view === 'ciudadano' && state.reportPoint
        ? [{ key: 'pin', kind: 'pin', position: state.reportPoint, text: '+', title: 'Punto del reporte' }]
        : [],
    [state.view, state.reportPoint],
  )

  const labels = useMemo<MarkerSpec[]>(
    () =>
      MAP_LABEL_LANDMARKS.map((l): MarkerSpec => ({ key: `l-${l.id}`, kind: 'hito', position: l.position, text: l.shortLabel, title: l.label })),
    [],
  )

  useHtmlMarkers(map, loaded, labels)
  useHtmlMarkers(map, loaded, hospitals)
  useHtmlMarkers(map, loaded, pumps)
  useHtmlMarkers(map, loaded, reports)
  useHtmlMarkers(map, loaded, endpoints)
  useHtmlMarkers(map, loaded, pin)
}
