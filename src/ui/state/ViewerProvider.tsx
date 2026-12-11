/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useMemo,
  useReducer,
  useState,
  type Dispatch,
  type ReactNode,
} from "react";
import type { EdgeId } from "../../types/domain";
import type {
  SimulationDataSource,
  SimulationSnapshot,
} from "../../data/simulated/types";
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
}

const ViewerContext = createContext<ViewerContextValue | null>(null);
const SnapshotContext = createContext<SimulationSnapshot | null>(null);

export interface ViewerProviderProps {
  dataSource: SimulationDataSource;
  children: ReactNode;
}

export function ViewerProvider({ dataSource, children }: ViewerProviderProps) {
  const [state, dispatch] = useReducer(viewerReducer, initialViewerState);
  const [basemapError, setBasemapError] = useState(false);
  const [buildingsError, setBuildingsError] = useState(false);
  const [reportBlockedEdgeIds, setReportBlockedEdgeIds] = useState<
    readonly EdgeId[]
  >([]);

  const snapshot = useMemo(
    () => dataSource.getSnapshot(state.scenario, state.hour, state.k),
    [dataSource, state.scenario, state.hour, state.k],
  );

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
    }),
    [state, basemapError, buildingsError, reportBlockedEdgeIds],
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
