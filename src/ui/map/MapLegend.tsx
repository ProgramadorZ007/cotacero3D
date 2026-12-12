import { Droplets, Route } from 'lucide-react'
import type { FloodLevel } from '../../types/domain'
import { FloatingPanel } from '../hud/FloatingPanel'
import { levelPresentation } from '../lib/levels'
import { useViewer } from '../state/ViewerProvider'
import { BLOCKED_COLOR, PUMP_COLOR } from './roadLayers'

const LEVELS: readonly FloodLevel[] = [1, 2, 3]

/** Leyenda del mapa: niveles, ruta, motobombas y bloqueo por reporte confirmado. */
export function MapLegend() {
  const { state } = useViewer()

  return (
    <FloatingPanel
      aria-label="Leyenda del mapa"
      className="flex w-64 flex-col gap-3 p-3 text-xs text-slate-200"
    >
      <ul aria-label="Niveles operativos" className="flex flex-col gap-1.5">
        {LEVELS.map((level) => {
          const presentation = levelPresentation(level)
          return (
            <li key={level} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-1.5 w-6 shrink-0 rounded-full"
                style={{ backgroundColor: presentation.colorHex }}
              />
              <span className="font-semibold tabular-nums" style={{ color: presentation.colorHex }}>
                {presentation.label}
              </span>
              <span className="text-slate-400">{presentation.description}</span>
            </li>
          )
        })}
      </ul>

      <ul aria-label="Símbolos del mapa" className="flex flex-col gap-1.5 border-t border-slate-800/80 pt-2">
        <li className="flex items-center gap-2">
          <Route aria-hidden="true" className="size-4 shrink-0" style={{ color: PUMP_COLOR }} />
          <span>Ruta de ambulancia</span>
        </li>
        <li className="flex items-center gap-2">
          <Droplets aria-hidden="true" className="size-4 shrink-0" style={{ color: PUMP_COLOR }} />
          <span>Motobombas</span>
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-0 w-4 shrink-0 border-t-[3px] border-dashed"
            style={{ borderColor: BLOCKED_COLOR }}
          />
          <span>Bloqueo por reporte confirmado</span>
        </li>
      </ul>

      <p role="note" className="text-[11px] tabular-nums text-slate-400">
        Niveles estimados con las {state.k} motobombas desplegadas
      </p>
    </FloatingPanel>
  )
}
