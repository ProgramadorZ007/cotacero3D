import { useId, type ChangeEvent } from 'react'
import { CloudRain, Pause, Play } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { ScenarioId } from '../../data/simulated/types'
import { formatHours } from '../lib/format'
import { MAX_HOUR } from '../state/viewerState'
import { useSnapshot, useViewer } from '../state/ViewerProvider'

const SCENARIO_OPTIONS: readonly { id: ScenarioId; label: string }[] = [
  { id: 'nino-costero', label: 'El Niño Costero' },
  { id: 'tormenta-moderada', label: 'Tormenta Moderada' },
  { id: 'pronostico-48h', label: 'Pronóstico 48 h (Open-Meteo)' },
]

function isScenarioId(value: string): value is ScenarioId {
  return SCENARIO_OPTIONS.some((o) => o.id === value)
}

export interface TimelineDockProps {
  className?: string
}

/** Barra de simulación del Operador: escenario, reproducción, hora y lluvia estimada. */
export function TimelineDock({ className }: TimelineDockProps) {
  const { state, dispatch } = useViewer()
  const { rainMmH } = useSnapshot()
  const baseId = useId()
  const scenarioId = `${baseId}-escenario`
  const hourId = `${baseId}-hora`

  const onScenario = (e: ChangeEvent<HTMLSelectElement>) => {
    if (isScenarioId(e.target.value)) dispatch({ type: 'setScenario', scenario: e.target.value })
  }

  return (
    <div
      role="region"
      aria-label="Simulación de lluvia"
      className={twMerge(
        'flex min-h-14 min-w-0 items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/90 px-2 py-1.5 shadow-2xl backdrop-blur-md',
        className,
      )}
    >
      <label htmlFor={scenarioId} className="sr-only">
        Escenario de lluvia
      </label>
      <select
        id={scenarioId}
        value={state.scenario}
        onChange={onScenario}
        className="min-h-11 w-40 shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-500"
      >
        {SCENARIO_OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => dispatch({ type: 'setPlaying', playing: !state.playing })}
        aria-label={state.playing ? 'Pausar simulación' : 'Reproducir simulación'}
        className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-cyan-500 text-slate-950 hover:bg-cyan-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
      >
        {state.playing ? <Pause aria-hidden="true" className="size-5" /> : <Play aria-hidden="true" className="size-5" />}
      </button>

      <label htmlFor={hourId} className="sr-only">
        Hora de simulación
      </label>
      <input
        id={hourId}
        type="range"
        min={0}
        max={MAX_HOUR}
        step={1}
        value={state.hour}
        aria-valuetext={formatHours(state.hour)}
        onChange={(e) => dispatch({ type: 'setHour', hour: e.target.valueAsNumber })}
        className="h-11 min-w-16 flex-1 accent-cyan-500 focus-visible:outline-2 focus-visible:outline-cyan-500"
      />
      <output htmlFor={hourId} className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-100">
        {formatHours(state.hour)}
      </output>

      <span className="hidden shrink-0 items-center gap-1 whitespace-nowrap text-xs tabular-nums text-slate-300 xl:flex" title="Lluvia estimada en la hora simulada">
        <CloudRain aria-hidden="true" className="size-4 text-cyan-400" />
        {(rainMmH ?? 0).toLocaleString('es-PE', { maximumFractionDigits: 1 })} mm/h estimado
      </span>
    </div>
  )
}
