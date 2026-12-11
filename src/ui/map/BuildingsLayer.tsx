import { FloatingPanel } from '../hud/FloatingPanel'
import { useBuildingsLayer } from './useBuildingsLayer'
import type { UseMapLibreResult } from './useMapLibre'

/** Añade la capa de edificios y muestra el tooltip del hospital bajo el cursor. */
export function BuildingsLayer(props: UseMapLibreResult) {
  const hover = useBuildingsLayer(props)
  if (hover === null) return null
  return (
    <FloatingPanel
      role="tooltip"
      className="pointer-events-none fixed z-40 px-3 py-1.5 text-sm text-slate-100"
      style={{ left: hover.x + 12, top: hover.y + 12 }}
    >
      {hover.name}
    </FloatingPanel>
  )
}
