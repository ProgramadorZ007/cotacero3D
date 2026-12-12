/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
} from "react";
import type { EdgeId } from "../../types/domain";
import type { SimulationSnapshot } from "../../data/simulated/types";
import type { RoadNetwork } from "../../data/engine/types";
import type { DataPhase, EngineSession } from "./useEngineSession";
import {
  initialViewerState,
  viewerReducer,
  type ViewerAction,
  type ViewerState,
} from "./viewerState";

export interface ViewerContextValue {
  state: ViewerState;
  dispatch: Dispatch<ViewerAction>;
  /** Aviso de fallo al cargar el mapa base (Req. 9.7). */
  basemapError: boolean;
  setBasemapError: (value: boolean) => void;
  /** Aviso de fallo al cargar los edificios (Req. 7.7). */
  buildingsError: boolean;
  setBuildingsError: (value: boolean) => void;
  /** Tramos bloqueados por reportes ciudadanos confirmados en Nivel 3 (módulo de triaje). */
  reportBlockedEdgeIds: readonly EdgeId[];
  setReportBlockedEdgeIds: (ids: readonly EdgeId[]) => void;
  /** Red vial activa (motor o respaldo simulado). */
  network: RoadNetwork;
  /** Fase de carga de datos. */
  phase: DataPhase;
  /** Aviso en español de carga o cálculo fallido; null si no hay. */
  notice: string | null;
  /** true mientras el motor recalcula el snapshot. */
  computing: boolean;
}

const ViewerContext = createContext<ViewerContextValue | null>(null);
const SnapshotContext = createContext<SimulationSnapshot | null>(null);

export interface ViewerProviderProps {
  session: EngineSession;
  children: ReactNode;
}

export function ViewerProvider({ session, children }: ViewerProviderProps) {
  const [state, dispatch] = useReducer(viewerReducer, initialViewerState);
  const [basemapError, setBasemapError] = useState(false);
  const [buildingsError, setBuildingsError] = useState(false);
  const [reportBlockedEdgeIds, setReportBlockedEdgeIds] = useState<
    readonly EdgeId[]
  >([]);

  const { feed, network, phase, notice } = session;
  const { snapshot, computing } = useSyncExternalStore(
    feed.subscribe,
    feed.getState,
  );

  // Cualquier cambio de escenario, hora, k o bloqueos solicita un nuevo c�lculo.
  // El alimentador del motor fusiona solicitudes iguales a la en curso.
  const { scenario, hour, k } = state;
  useEffect(() => {
    feed.request({ scenario, hour, k, blockedEdgeIds: reportBlockedEdgeIds });
  }, [feed, scenario, hour, k, reportBlockedEdgeIds]);

  const value = useMemo<ViewerContextValue>(
    () => ({
      state,
      dispatch,
      basemapError,
      setBasemapError,
      buildingsError,
      setBuildingsError,
      reportBlockedEdgeIds,
      setReportBlockedEdgeIds,
      network,
      phase,
      notice,
      computing,
    }),
    [
      state,
      basemapError,
      buildingsError,
      reportBlockedEdgeIds,
      network,
      phase,
      notice,
      computing,
    ],
  );

  return (
    <ViewerContext.Provider value={value}>
      <SnapshotContext.Provider value={snapshot}>
        {children}
      </SnapshotContext.Provider>
    </ViewerContext.Provider>
  );
}

export function useViewer(): ViewerContextValue {
  const ctx = useContext(ViewerContext);
  if (ctx === null)
    throw new Error("useViewer debe usarse dentro de <ViewerProvider>");
  return ctx;
}

export function useSnapshot(): SimulationSnapshot {
  const ctx = useContext(SnapshotContext);
  if (ctx === null)
    throw new Error("useSnapshot debe usarse dentro de <ViewerProvider>");
  return ctx;
}
