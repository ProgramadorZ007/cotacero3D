import { useId } from 'react'
import { Minus, Plus } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { ComparisonCard } from '../ComparisonCard'
import { formatCount } from '../../lib/format'
import { levelPresentation } from '../../lib/levels'
import { MAX_K } from '../../state/viewerState'
import { useSnapshot, useViewer } from '../../state/ViewerProvider'

/** Pestaña "Motobombas": K, vista Sin/Con bombas, indicadores Antes/Después y ranking. */
export function PumpsTab() {
  const { state, dispatch } = useViewer()
  const { indicators, pumps, pumpRanking } = useSnapshot()
  const kId = useId()
  const ranking = pumpRanking ?? []
  const shortfall = state.k > 0 && pumps.length < state.k

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Motobombas disponibles" className="flex flex-col gap-2">
        <label htmlFor={kId} className="text-xs font-medium uppercase tracking-wider text-slate-400">
          Motobombas disponibles (K)
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Una motobomba menos"
            disabled={state.k <= 0}
            onClick={() => dispatch({ type: 'setK', k: state.k - 1 })}
            className="flex size-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            <Minus aria-hidden="true" className="size-4" />
          </button>
          <input
            id={kId}
            type="range"
            min={0}
            max={MAX_K}
            value={state.k}
            onChange={(e) => dispatch({ type: 'setK', k: e.target.valueAsNumber })}
            className="h-11 flex-1 accent-cyan-500"
          />
          <button
            type="button"
            aria-label="Una motobomba más"
            disabled={state.k >= MAX_K}
            onClick={() => dispatch({ type: 'setK', k: state.k + 1 })}
            className="flex size-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
          <output htmlFor={kId} className="w-8 text-center text-xl font-bold tabular-nums text-cyan-300">
            {state.k}
          </output>
        </div>
      </section>

      <div role="radiogroup" aria-label="Vista del mapa" className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900/60 p-1">
        {([false, true] as const).map((withPumps) => {
          const selected = state.showPumps === withPumps
          return (
            <button
              key={String(withPumps)}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => dispatch({ type: 'setShowPumps', showPumps: withPumps })}
              className={twMerge(
                'min-h-11 rounded-md text-sm font-medium',
                selected ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500' : 'text-slate-400 hover:text-slate-200',
              )}
            >
              {withPumps ? 'Mapa con bombas' : 'Mapa sin bombas'}
            </button>
          )
        })}
      </div>

      <section aria-label="Antes y después" className="flex flex-col gap-2">
        {indicators.map((indicator) => (
          <ComparisonCard key={indicator.id} indicator={indicator} />
        ))}
      </section>

      <section aria-label="Ranking de ubicaciones" className="flex flex-col gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">Ranking de ubicaciones</h3>
        {shortfall && (
          <p role="note" className="text-xs tabular-nums text-amber-400">
            Solo {pumps.length} de {state.k} motobombas aportan mejora estimada en este escenario.
          </p>
        )}
        {ranking.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
            {state.k === 0 ? 'Sube K para asignar motobombas.' : 'Ninguna celda inundada mejora la conectividad estimada.'}
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {ranking.map((entry) => {
              const level = levelPresentation(entry.levelBefore)
              return (
                <li key={entry.cellId} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-xs font-bold text-slate-950">
                    P{entry.rank}
                  </span>
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold tabular-nums text-emerald-300">
                      +{formatCount(entry.reconnectedPopulation)} personas estimadas
                    </p>
                    <p className="truncate text-slate-400">
                      Celda {entry.cellId} · <span style={{ color: level.colorHex }}>{level.label}</span> antes · {entry.affectedEdgeCount} tramos
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-500" title="Acumulado estimado">
                    Σ {formatCount(entry.cumulativePopulation)}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </div>
  )
}
