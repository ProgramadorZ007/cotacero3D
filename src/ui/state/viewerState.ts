import type {
  RouteProfileId,
  ScenarioId,
  TabId,
  ViewMode,
} from '../../data/simulated/types'
import type { LngLat } from '../../types/domain'
import { DEFAULT_DESTINATION_ID, DEFAULT_ORIGIN_ID, landmarkById } from '../lib/landmarks'

/** Qué fija el próximo clic en el mapa. */
export type PickMode = 'ninguno' | 'reporte' | 'origen' | 'destino'

export interface RouteEndpoint {
  /** Id del hito elegido, o `null` si se eligió en el mapa. */
  landmarkId: string | null
  position: LngLat
  label: string
}

export interface ViewerState {
  scenario: ScenarioId
  /** Entero 0..48. */
  hour: number
  /** Entero 0..10. */
  k: number
  view: ViewMode
  tab: TabId
  /** Reproducción automática del timeline. */
  playing: boolean
  /** true: niveles con las K motobombas; false: niveles sin bombas. */
  showPumps: boolean
  profile: RouteProfileId
  origin: RouteEndpoint
  destination: RouteEndpoint
  pickMode: PickMode
  /** Punto elegido en el mapa para un reporte ciudadano. */
  reportPoint: LngLat | null
  /** Panel inferior (móvil) minimizado. */
  sheetCollapsed: boolean
}

export type ViewerAction =
  | { type: 'setScenario'; scenario: ScenarioId }
  | { type: 'setHour'; hour: number }
  | { type: 'tick' }
  | { type: 'setPlaying'; playing: boolean }
  | { type: 'setK'; k: number }
  | { type: 'setView'; view: ViewMode }
  | { type: 'setTab'; tab: TabId }
  | { type: 'setShowPumps'; showPumps: boolean }
  | { type: 'setProfile'; profile: RouteProfileId }
  | { type: 'setEndpoint'; which: 'origen' | 'destino'; endpoint: RouteEndpoint }
  | { type: 'swapEndpoints' }
  | { type: 'setPickMode'; pickMode: PickMode }
  | { type: 'mapPick'; position: LngLat }
  | { type: 'clearReportPoint' }
  | { type: 'setSheetCollapsed'; collapsed: boolean }

export const MAX_HOUR = 48
export const MAX_K = 10

/**
 * Hora inicial: con El Niño Costero a +40 h ya hay tramos en Nivel 2 y 3 y las
 * motobombas reconectan población (calibrado en `initialScenario.realDataset.test.ts`).
 */
export const INITIAL_SCENARIO: ScenarioId = 'nino-costero'
export const INITIAL_HOUR = 40

function endpointFromLandmark(id: string): RouteEndpoint {
  const landmark = landmarkById(id)
  return { landmarkId: landmark.id, position: landmark.position, label: landmark.label }
}

export const initialViewerState: ViewerState = {
  scenario: INITIAL_SCENARIO,
  hour: INITIAL_HOUR,
  k: 4,
  view: 'operador',
  tab: 'motobombas',
  playing: false,
  showPumps: true,
  profile: 'ambulance',
  origin: endpointFromLandmark(DEFAULT_ORIGIN_ID),
  destination: endpointFromLandmark(DEFAULT_DESTINATION_ID),
  pickMode: 'ninguno',
  reportPoint: null,
  sheetCollapsed: false,
}

const OPERATOR_TABS: readonly TabId[] = ['motobombas', 'rutas', 'triaje', 'alertas']
const CITIZEN_TABS: readonly TabId[] = ['mapa', 'reportar']

export function visibleTabs(view: ViewMode): readonly TabId[] {
  return view === 'operador' ? OPERATOR_TABS : CITIZEN_TABS
}

/** Perfiles disponibles en cada vista. */
export function profilesFor(view: ViewMode): readonly RouteProfileId[] {
  return view === 'operador'
    ? ['ambulance', 'rescue_vehicle', 'pedestrian']
    : ['pedestrian', 'rescue_vehicle']
}

/** Trunca a entero y limita a [0, max]. NaN se trata como 0; ±Infinity se limita. */
function clampInt(value: number, max: number): number {
  if (Number.isNaN(value)) return 0
  const truncated = Math.trunc(value)
  if (truncated < 0) return 0
  if (truncated > max) return max
  return truncated + 0 // evita -0
}

function mapPointEndpoint(position: LngLat): RouteEndpoint {
  return { landmarkId: null, position, label: 'Punto elegido en el mapa' }
}

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'setScenario':
      return { ...state, scenario: action.scenario }
    case 'setHour':
      return { ...state, hour: clampInt(action.hour, MAX_HOUR) }
    case 'tick': {
      const hour = Math.min(MAX_HOUR, state.hour + 1)
      return { ...state, hour, playing: hour < MAX_HOUR && state.playing }
    }
    case 'setPlaying':
      // Si ya está en la última hora, Play reinicia desde +0 h.
      if (action.playing && state.hour >= MAX_HOUR) return { ...state, hour: 0, playing: true }
      return { ...state, playing: action.playing }
    case 'setK':
      return { ...state, k: clampInt(action.k, MAX_K) }
    case 'setView': {
      const tabs = visibleTabs(action.view)
      const tab = tabs.includes(state.tab) ? state.tab : tabs[0]
      const profiles = profilesFor(action.view)
      const profile = profiles.includes(state.profile) ? state.profile : profiles[0]
      const pickMode: PickMode = tab === 'reportar' ? 'reporte' : 'ninguno'
      return { ...state, view: action.view, tab, profile, pickMode, playing: false }
    }
    case 'setTab':
      return visibleTabs(state.view).includes(action.tab)
        ? { ...state, tab: action.tab, pickMode: action.tab === 'reportar' ? 'reporte' : 'ninguno' }
        : state
    case 'setShowPumps':
      return { ...state, showPumps: action.showPumps }
    case 'setProfile':
      return { ...state, profile: action.profile }
    case 'setEndpoint':
      return action.which === 'origen'
        ? { ...state, origin: action.endpoint, pickMode: 'ninguno' }
        : { ...state, destination: action.endpoint, pickMode: 'ninguno' }
    case 'swapEndpoints':
      return { ...state, origin: state.destination, destination: state.origin }
    case 'setPickMode':
      return { ...state, pickMode: action.pickMode }
    case 'mapPick':
      switch (state.pickMode) {
        case 'reporte':
          return { ...state, reportPoint: action.position }
        case 'origen':
          return { ...state, origin: mapPointEndpoint(action.position), pickMode: 'ninguno' }
        case 'destino':
          return { ...state, destination: mapPointEndpoint(action.position), pickMode: 'ninguno' }
        case 'ninguno':
          return state
      }
      break
    case 'clearReportPoint':
      return { ...state, reportPoint: null }
    case 'setSheetCollapsed':
      return { ...state, sheetCollapsed: action.collapsed }
  }
  return state
}
