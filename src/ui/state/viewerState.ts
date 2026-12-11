import type { ScenarioId, TabId, ViewMode } from '../../data/simulated/types';

export interface ViewerState {
  scenario: ScenarioId;
  /** Entero 0..48. */
  hour: number;
  /** Entero 0..10. */
  k: number;
  view: ViewMode;
  tab: TabId;
}

export type ViewerAction =
  | { type: 'setScenario'; scenario: ScenarioId }
  | { type: 'setHour'; hour: number }
  | { type: 'setK'; k: number }
  | { type: 'setView'; view: ViewMode }
  | { type: 'setTab'; tab: TabId };

export const MAX_HOUR = 48;
export const MAX_K = 10;

export const initialViewerState: ViewerState = {
  scenario: 'pronostico-48h',
  hour: 0,
  k: 4,
  view: 'operador',
  tab: 'rutas',
};

const OPERATOR_TABS: readonly TabId[] = ['rutas', 'motobombas', 'incidentes', 'alertas'];
const CITIZEN_TABS: readonly TabId[] = ['rutas', 'incidentes', 'alertas'];

export function visibleTabs(view: ViewMode): readonly TabId[] {
  return view === 'operador' ? OPERATOR_TABS : CITIZEN_TABS;
}

/** Trunca a entero y limita a [0, max]. NaN se trata como 0; ±Infinity se limita. */
function clampInt(value: number, max: number): number {
  if (Number.isNaN(value)) return 0;
  const truncated = Math.trunc(value);
  if (truncated < 0) return 0;
  if (truncated > max) return max;
  return truncated + 0; // evita -0
}

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'setScenario':
      return { ...state, scenario: action.scenario };
    case 'setHour':
      return { ...state, hour: clampInt(action.hour, MAX_HOUR) };
    case 'setK':
      return { ...state, k: clampInt(action.k, MAX_K) };
    case 'setView': {
      const tab = visibleTabs(action.view).includes(state.tab) ? state.tab : 'rutas';
      return { ...state, view: action.view, tab };
    }
    case 'setTab':
      return visibleTabs(state.view).includes(action.tab) ? { ...state, tab: action.tab } : state;
  }
}
