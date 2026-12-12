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
import type { Building, HealthFacility } from "../../engine/index";
import type { EdgeId } from "../../types/domain";
import type { RouteQuery, SimulationSnapshot } from "../../data/simulated/types";
import type { RoadNetwork } from "../../data/engine/types";
import type { DataPhase, EngineSession } from "./useEngineSession";
import { useReportBlockedEdges } from "./useReportBlockedEdges";
import {
  initialViewerState,
  viewerReducer,
  type ViewerAction,
  type ViewerState,
} from "./viewerState";

/** Origen del mapa base: OpenFreeMap en línea o estilo local sin conexión. */
export type BasemapMode = "cargando" | "en-linea" | "local";

/** Intervalo de la reproducción del timeline, en milisegundos por hora simulada. */
export const PLAY_INTERVAL_MS = 900;

export interface ViewerContextValue {
  state: ViewerState;
  dispatch: Dispatch<ViewerAction>;
  /** Mapa base en uso. */
  basemapMode: BasemapMode;
  setBasemapMode: (mode: BasemapMode) => void;
  /** Tramos bloqueados por reportes ciudadanos confirmados en Nivel 3 (módulo de triaje). */
  reportBlockedEdgeIds: readonly EdgeId[];
  /** Red vial activa (motor o respaldo simulado). */
  network: RoadNetwork;
  buildings: readonly Building[];
  healthFacilities: readonly HealthFacility[];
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
  const [basemapMode, setBasemapMode] = useState<BasemapMode>("cargando");

  const { feed, network, phase, notice, buildings, healthFacilities } = session;
  const { snapshot, computing } = useSyncExternalStore(
    feed.subscribe,
    feed.getState,
  );
  const reportBlockedEdgeIds = useReportBlockedEdges(network);

  // Cualquier cambio de escenario, hora, K, bloqueos o ruta solicita un nuevo cálculo.
  // El alimentador del motor fusiona solicitudes iguales a la en curso.
  const { scenario, hour, k, profile, origin, destination } = state;
  const route = useMemo<RouteQuery>(
    () => ({ origin: origin.position, destination: destination.position, profile }),
    [origin.position, destination.position, profile],
  );
  useEffect(() => {
    feed.request({ scenario, hour, k, blockedEdgeIds: reportBlockedEdgeIds, route });
  }, [feed, scenario, hour, k, reportBlockedEdgeIds, route]);

  // Reproducción del timeline: avanza una hora por intervalo hasta +48 h.
  const { playing } = state;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => dispatch({ type: "tick" }), PLAY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [playing]);

  const value = useMemo<ViewerContextValue>(
    () => ({
      state,
      dispatch,
      basemapMode,
      setBasemapMode,
      reportBlockedEdgeIds,
      network,
      buildings,
      healthFacilities,
      phase,
      notice,
      computing,
    }),
    [
      state,
      basemapMode,
      reportBlockedEdgeIds,
      network,
      buildings,
      healthFacilities,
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
