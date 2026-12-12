import { useState } from 'react'
import { ChevronDown, ChevronUp, Layers } from 'lucide-react'
import type { FloodLevel } from '../../types/domain'
import { CRITICAL_ZONES_NOTE } from '../lib/criticalZones'
import { levelPresentation } from '../lib/levels'
import { BLOCKED_COLOR, PUMP_COLOR } from './roadLayers'

const LEVELS: readonly FloodLevel[] = [1, 2, 3]

function initiallyOpen(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(min-width: 1280px)').matches
    : true
}

/** Leyenda compacta y colapsable (máx. 240 px, una línea por elemento). */
export function MapLegend() {
  const [open, setOpen] = useState(initiallyOpen)

  return (
    <div className="pointer-events-auto w-max max-w-[240px] rounded-xl border border-slate-800/80 bg-slate-950/90 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 px-3 font-semibold"
      >
        <Layers aria-hidden="true" className="size-4 text-cyan-400" />
        Leyenda
        {open ? <ChevronDown aria-hidden="true" className="ml-auto size-4" /> : <ChevronUp aria-hidden="true" className="ml-auto size-4" />}
      </button>
      {open && (
        <ul aria-label="Leyenda del mapa" className="flex flex-col gap-1 whitespace-nowrap px-3 pb-3">
          {LEVELS.map((level) => {
            const p = levelPresentation(level)
            return (
              <li key={level} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-5 shrink-0 rounded-full" style={{ backgroundColor: p.colorHex }} />
                <span className="font-semibold" style={{ color: p.colorHex }}>{p.label}</span>
                <span className="truncate text-slate-400">{level === 1 ? 'normal' : level === 2 ? '15–30 cm estimado' : '>30 cm estimado'}</span>
              </li>
            )
          })}
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-5 shrink-0 rounded-full" style={{ backgroundColor: PUMP_COLOR }} />
            Ruta segura
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-0 w-5 shrink-0 border-t-2 border-dashed" style={{ borderColor: BLOCKED_COLOR }} />
            Vía directa inviable
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-5 shrink-0 rounded-full" style={{ backgroundColor: BLOCKED_COLOR }} />
            Cierre por reporte
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-full border border-dashed border-red-400 bg-red-500/10" />
            <span className="truncate" title={CRITICAL_ZONES_NOTE}>Zona crítica (sin DEM)</span>
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[9px] font-bold text-white">H</span>
            Hospital accesible
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">H</span>
            Hospital aislado
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-[8px] font-bold text-slate-950">P</span>
            Motobomba
          </li>
        </ul>
      )}
    </div>
  )
}
