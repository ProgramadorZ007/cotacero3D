import { useId, type ChangeEvent } from 'react'
import { CloudRain, Clock, Droplets } from 'lucide-react'
import type { ScenarioId } from '../../data/simulated/types'
import { formatHours } from '../lib/format'
import { MAX_HOUR, MAX_K } from '../state/viewerState'
import { useViewer } from '../state/ViewerProvider'
import { FloatingPanel } from './FloatingPanel'

const SCENARIO_OPTIONS: readonly { id: ScenarioId; label: string }[] = [
  { id: 'pronostico-48h', label: 'Pronóstico 48h' },
  { id: 'tormenta-moderada', label: 'Tormenta Moderada' },
  { id: 'nino-costero', label: 'El Niño Costero' },
]

function isScenarioId(value: string): value is ScenarioId {
  return SCENARIO_OPTIONS.some((o) => o.id === value)
}

const LABEL_CLASSES = 'flex items-center gap-2 text-sm font-medium text-slate-200'
const CONTROL_CLASSES =
  'w-full accent-cyan-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500'

export function SimulationPanel() {
  const { state, dispatch } = useViewer()
  const baseId = useId()
  const scenarioId = `${baseId}-scenario`
  const hourId = `${baseId}-hour`
  const kId = `${baseId}-k`

  if (state.view === 'ciudadano') return null

  const onScenario = (e: ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value
    if (isScenarioId(value)) dispatch({ type: 'setScenario', scenario: value })
  }

  return (
    <FloatingPanel
      role="region"
      aria-label="Panel de simulación"
      className="flex w-72 flex-col gap-5 p-4"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={scenarioId} className={LABEL_CLASSES}>
          <CloudRain aria-hidden="true" className="size-4 text-cyan-500" />
          Escenario de lluvia
        </label>
        <select
          id={scenarioId}
          value={state.scenario}
          onChange={onScenario}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500"
        >
          {SCENARIO_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor={hourId} className={LABEL_CLASSES}>
            <Clock aria-hidden="true" className="size-4 text-cyan-500" />
            Hora de simulación
          </label>
          <output htmlFor={hourId} className="text-sm font-semibold tabular-nums text-slate-100">
            {formatHours(state.hour)}
          </output>
        </div>
        <input
          id={hourId}
          type="range"
          min={0}
          max={MAX_HOUR}
          step={1}
          value={state.hour}
          aria-valuetext={formatHours(state.hour)}
          onChange={(e) => dispatch({ type: 'setHour', hour: e.target.valueAsNumber })}
          className={CONTROL_CLASSES}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor={kId} className={LABEL_CLASSES}>
            <Droplets aria-hidden="true" className="size-4 text-cyan-500" />
            Motobombas disponibles (K)
          </label>
          <output htmlFor={kId} className="text-sm font-semibold tabular-nums text-slate-100">
            {state.k}
          </output>
        </div>
        <input
          id={kId}
          type="range"
          min={0}
          max={MAX_K}
          step={1}
          value={state.k}
          onChange={(e) => dispatch({ type: 'setK', k: e.target.valueAsNumber })}
          className={CONTROL_CLASSES}
        />
      </div>
    </FloatingPanel>
  )
}
