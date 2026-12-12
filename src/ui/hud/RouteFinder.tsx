import { useId, type ChangeEvent } from 'react'
import { ArrowUpDown, Ambulance, Car, Crosshair, Footprints, ShieldAlert, Truck } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { RouteProfileId, TacticalRoute } from '../../data/simulated/types'
import { formatDistance, formatMinutes } from '../lib/format'
import { LANDMARKS, landmarkById } from '../lib/landmarks'
import { profilesFor, type RouteEndpoint } from '../state/viewerState'
import { useSnapshot, useViewer } from '../state/ViewerProvider'

const PROFILE_COPY: Readonly<Record<'operador' | 'ciudadano', Readonly<Record<RouteProfileId, { label: string; Icon: typeof Car }>>>> = {
  operador: {
    ambulance: { label: 'Ambulancia', Icon: Ambulance },
    rescue_vehicle: { label: 'Rescate', Icon: Truck },
    pedestrian: { label: 'A pie', Icon: Footprints },
  },
  ciudadano: {
    ambulance: { label: 'Ambulancia', Icon: Ambulance },
    rescue_vehicle: { label: 'Vehículo', Icon: Car },
    pedestrian: { label: 'A pie', Icon: Footprints },
  },
}

const MAP_OPTION = '__mapa__'

function EndpointField({ which, endpoint }: { which: 'origen' | 'destino'; endpoint: RouteEndpoint }) {
  const { state, dispatch } = useViewer()
  const id = useId()
  const picking = state.pickMode === which
  const onChange = (e: ChangeEvent<HTMLSelectElement>) => {
    if (e.target.value === MAP_OPTION) {
      dispatch({ type: 'setPickMode', pickMode: which })
      return
    }
    const landmark = landmarkById(e.target.value)
    dispatch({
      type: 'setEndpoint',
      which,
      endpoint: { landmarkId: landmark.id, position: landmark.position, label: landmark.label },
    })
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
        <span
          aria-hidden="true"
          className={twMerge(
            'flex size-5 items-center justify-center rounded-full text-[10px] font-bold',
            which === 'origen' ? 'border border-cyan-400 bg-slate-950 text-cyan-300' : 'bg-cyan-500 text-slate-950',
          )}
        >
          {which === 'origen' ? 'A' : 'B'}
        </span>
        {which === 'origen' ? 'Origen' : 'Destino'}
      </label>
      <div className="flex gap-1.5">
        <select
          id={id}
          value={endpoint.landmarkId ?? MAP_OPTION}
          onChange={onChange}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-500"
        >
          {LANDMARKS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
          <option value={MAP_OPTION}>Punto elegido en el mapa</option>
        </select>
        <button
          type="button"
          aria-pressed={picking}
          aria-label={`Elegir ${which} en el mapa`}
          title="Elegir en el mapa"
          onClick={() => dispatch({ type: 'setPickMode', pickMode: picking ? 'ninguno' : which })}
          className={twMerge(
            'flex size-11 shrink-0 items-center justify-center rounded-lg border',
            picking ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800',
          )}
        >
          <Crosshair aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'good' }) {
  return (
    <div className="flex flex-col rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2">
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd
        className={twMerge(
          'text-base font-semibold tabular-nums text-slate-100',
          tone === 'warn' && 'text-amber-300',
          tone === 'good' && 'text-emerald-300',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

function RouteResultCard({ route, simple }: { route: TacticalRoute; simple: boolean }) {
  if (!route.found) {
    return (
      <div role="alert" className="flex gap-2 rounded-lg border border-red-500/60 bg-red-500/10 p-3 text-sm text-red-200">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>
          Destino aislado: todas las rutas posibles cruzan vías en Nivel 3 (&gt;30 cm estimado) o bloqueos confirmados.
          {route.directBlocked && ' La vía directa (roja punteada) no es transitable.'}
        </p>
      </div>
    )
  }
  const delay = route.delayMin ?? 0
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-2">
        <Metric label="Tiempo en ruta segura" value={route.timeMin === null ? '—' : `${formatMinutes(route.timeMin)} estimados`} />
        <Metric
          label="Tiempo adicional vs. vía seca"
          value={delay < 0.5 ? 'Sin demora estimada' : `+${formatMinutes(delay)} estimados`}
          tone={delay < 0.5 ? 'good' : 'warn'}
        />
        <Metric label="Distancia estimada" value={formatDistance(route.distanceM)} />
        {!simple && <Metric label="Tramos Nivel 2 atravesados" value={String(route.level2EdgeCount)} tone={route.level2EdgeCount > 0 ? 'warn' : undefined} />}
        {!simple && <Metric label="Tramos Nivel 3 evitados" value={String(route.level3AvoidedCount)} tone={route.level3AvoidedCount > 0 ? 'good' : undefined} />}
      </dl>
      {route.directBlocked && (
        <p className="text-xs text-slate-300">
          <span className="mr-1 inline-block h-0 w-5 border-t-2 border-dashed border-red-500 align-middle" aria-hidden="true" />
          La vía directa cruza zonas en Nivel 3 o bloqueadas; la ruta segura (cian) las evita.
        </p>
      )}
      {route.level2EdgeCount > 0 && simple && (
        <p className="text-xs text-amber-300">La ruta pasa por tramos con anegamiento moderado (15–30 cm estimado): avance con precaución.</p>
      )}
    </div>
  )
}

export interface RouteFinderProps {
  /** Versión simple para la Vista Ciudadano. */
  simple?: boolean
}

/** Origen, destino y perfil del ruteo táctico, con el resultado del motor. */
export function RouteFinder({ simple = false }: RouteFinderProps) {
  const { state, dispatch } = useViewer()
  const { tacticalRoute } = useSnapshot()
  const copy = PROFILE_COPY[state.view]

  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Perfil de movilidad" className={twMerge('grid gap-1 rounded-lg border border-slate-800 bg-slate-900/60 p-1', simple ? 'grid-cols-2' : 'grid-cols-3')}>
        {profilesFor(state.view).map((profile) => {
          const { label, Icon } = copy[profile]
          const selected = state.profile === profile
          return (
            <button
              key={profile}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => dispatch({ type: 'setProfile', profile })}
              className={twMerge(
                'flex min-h-11 items-center justify-center gap-1.5 rounded-md text-sm font-medium',
                selected ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500' : 'text-slate-400 hover:text-slate-200',
              )}
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </button>
          )
        })}
      </div>

      <EndpointField which="origen" endpoint={state.origin} />
      <div className="-my-1 flex justify-center">
        <button
          type="button"
          onClick={() => dispatch({ type: 'swapEndpoints' })}
          className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs text-slate-400 hover:text-slate-200"
        >
          <ArrowUpDown aria-hidden="true" className="size-4" /> Invertir
        </button>
      </div>
      <EndpointField which="destino" endpoint={state.destination} />

      {tacticalRoute ? (
        <RouteResultCard route={tacticalRoute} simple={simple} />
      ) : (
        <p className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">Calculando la ruta segura…</p>
      )}

      {!simple && tacticalRoute && tacticalRoute.isolatedHospitalNames.length > 0 && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          <p className="font-semibold">Hospitales sin acceso viable estimado desde el origen</p>
          <ul className="mt-1 list-inside list-disc">
            {tacticalRoute.isolatedHospitalNames.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
