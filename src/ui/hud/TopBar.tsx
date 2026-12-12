import { CloudOff, Info, LoaderCircle, Shield, Siren, TriangleAlert, Users } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { ViewMode } from '../../data/simulated/types'
import { CRITICAL_ZONES_NOTE } from '../lib/criticalZones'
import { levelPresentation, situationLabel } from '../lib/levels'
import { useSnapshot, useViewer } from '../state/ViewerProvider'

export const ESTIMATION_SCOPE =
  'Red vial, edificios y centros de salud de OpenStreetMap del centro de Chiclayo. ' +
  `Sin modelo de elevación: la inundación se estima con ${CRITICAL_ZONES_NOTE} y escenarios de lluvia. ` +
  'Todas las cifras son estimadas y orientan decisiones; no son mediciones.'

const VIEWS: ReadonlyArray<{ view: ViewMode; label: string; short: string; Icon: typeof Shield }> = [
  { view: 'operador', label: 'Operador COER', short: 'COER', Icon: Shield },
  { view: 'ciudadano', label: 'Ciudadano', short: 'Ciudadano', Icon: Users },
]

function ViewSwitch() {
  const { state, dispatch } = useViewer()
  return (
    <div role="radiogroup" aria-label="Vista" className="flex shrink-0 gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-1">
      {VIEWS.map(({ view, label, short, Icon }) => {
        const selected = state.view === view
        return (
          <button
            key={view}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            onClick={() => dispatch({ type: 'setView', view })}
            className={twMerge(
              'flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-cyan-500 sm:px-3',
              selected ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800',
            )}
          >
            {/* En móvil sin ícono: deja sitio para que el nivel global se lea completo. */}
            <Icon aria-hidden="true" className="hidden size-4 sm:block" />
            <span className="hidden sm:inline">{label}</span>
            <span className="sm:hidden">{short}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Barra superior única: marca, nivel operativo global, alcance de la estimación y conmutador de vista. */
export function TopBar() {
  const { maxLevel } = useSnapshot()
  const { phase, notice, computing, basemapMode } = useViewer()
  const level = levelPresentation(maxLevel)

  return (
    <header className="flex h-14 min-w-0 items-center gap-2 border-b border-slate-800/80 bg-slate-950/95 px-3 text-slate-100 sm:gap-3">
      <h1 className="shrink-0 text-base font-bold tracking-tight">
        CotaCero 3D<span className="hidden font-medium text-slate-400 md:inline"> · Chiclayo</span>
      </h1>

      <div
        role="status"
        aria-label={`Nivel operativo global: ${situationLabel(maxLevel)}`}
        className={twMerge(
          'flex min-w-0 shrink items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold',
          maxLevel === 3 && 'border-red-500/60 bg-red-500/15 text-red-300',
          maxLevel === 2 && 'border-amber-500/60 bg-amber-500/15 text-amber-300',
          maxLevel === 1 && 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300',
        )}
      >
        <Siren aria-hidden="true" className={twMerge('hidden size-3.5 shrink-0 sm:block', maxLevel === 3 && 'animate-pulse motion-reduce:animate-none')} />
        <span className="truncate whitespace-nowrap">
          <span className="sm:hidden">{level.label}</span>
          <span className="hidden sm:inline">{situationLabel(maxLevel)}</span>
        </span>
      </div>

      <span
        tabIndex={0}
        title={ESTIMATION_SCOPE}
        aria-label={`Estimación operativa. ${ESTIMATION_SCOPE}`}
        className="group relative hidden shrink-0 items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 focus-visible:outline-2 focus-visible:outline-cyan-500 lg:flex"
      >
        <Info aria-hidden="true" className="size-3.5" />
        Estimación operativa
        <span
          role="tooltip"
          className="pointer-events-none absolute left-0 top-full z-50 mt-2 hidden w-80 rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs font-normal leading-relaxed text-slate-300 shadow-2xl group-hover:block group-focus-visible:block"
        >
          {ESTIMATION_SCOPE}
        </span>
      </span>

      {basemapMode === 'local' && (
        <span
          title="OpenFreeMap no respondió: se usa un mapa base local con la red vial del dataset."
          className="hidden shrink-0 items-center gap-1 rounded-md border border-amber-500/50 px-2 py-1 text-xs text-amber-300 md:flex"
        >
          <CloudOff aria-hidden="true" className="size-3.5" /> Mapa local
        </span>
      )}
      {phase === 'respaldo' && (
        <span title={notice ?? undefined} className="hidden shrink-0 items-center gap-1 rounded-md border border-amber-500/50 px-2 py-1 text-xs text-amber-300 md:flex">
          <TriangleAlert aria-hidden="true" className="size-3.5" /> Datos de respaldo
        </span>
      )}
      {(phase === 'cargando' || computing) && (
        <span role="status" aria-label={phase === 'cargando' ? 'Cargando datos' : 'Calculando'} className="shrink-0 text-cyan-300">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        </span>
      )}

      <div className="ml-auto">
        <ViewSwitch />
      </div>
    </header>
  )
}
