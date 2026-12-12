// Tipos del módulo de integración del motor. Sin React, DOM ni MapLibre.

import type {
  CellId,
  DatasetBase,
  Demand,
  EdgeId,
  HealthFacility,
  NodeId,
  RoadEdge,
  WeatherSeries,
  optimizePumps,
} from "../../engine/index";
import type {
  RouteQuery,
  ScenarioId,
  SimulationSnapshot,
} from "../simulated/types";

export interface SnapshotQuery {
  scenario: ScenarioId;
  hour: number; // entero 0..48 (se normaliza)
  k: number; // entero 0..10 (se normaliza)
  blockedEdgeIds: readonly EdgeId[]; // Bloqueos_Reporte, ya filtrados a la Red_Vial
  /** Ruta táctica opcional (origen, destino y perfil elegidos en la UI). */
  route?: RouteQuery | null;
}

export interface RoadNetwork {
  edges: readonly RoadEdge[];
  edgeIds: ReadonlySet<EdgeId>;
  origin: "motor" | "simulado";
}

export interface EngineContext {
  dataset: DatasetBase;
  weather: WeatherSeries;
  network: RoadNetwork;
  demand: Demand; // deriveDemand, una sola vez
  baseNodeId: NodeId; // Base_Operativa
  hospitals: readonly { facility: HealthFacility; nodeId: NodeId }[];
  /** Referencias en condiciones normales (todas las celdas en Nivel 1, sin bloqueos). */
  baseline: {
    connectedPopulation: number;
    reachableHospitals: number;
    edgeCount: number;
  };
  /** Ids de celdas que tienen al menos un tramo (firma del plan). */
  routedCellIds: readonly CellId[];
}

export interface FeedState {
  snapshot: SimulationSnapshot;
  computing: boolean;
  /** Mensaje en español si el cálculo falló; null en caso contrario. */
  error: string | null;
}

export interface SnapshotFeed {
  getState(): FeedState; // referencia estable mientras no cambie
  subscribe(listener: () => void): () => void;
  request(query: SnapshotQuery): void;
  dispose(): void;
}

/** Dependencias inyectables para pruebas (contador de invocaciones del optimizador). */
export interface EngineDeps {
  optimizePumps: typeof optimizePumps;
  maxPlanCacheEntries: number; // 32 por defecto
}
