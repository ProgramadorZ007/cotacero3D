import type {
  FloodLevel,
  RouteResult,
  PumpPlacement,
  IncidentReport,
  EdgeId,
} from "../../types/domain";

export type ScenarioId =
  "pronostico-48h" | "tormenta-moderada" | "nino-costero";
export type ViewMode = "operador" | "ciudadano";
export type TabId = "rutas" | "motobombas" | "incidentes" | "alertas";

export interface Bulletin {
  id: string;
  level: FloodLevel;
  /** Vía afectada (nombre) y, si se conoce, el tramo del grafo. */
  roadName: string;
  edgeId?: EdgeId;
  message: string;
  /** Marca de tiempo ISO 8601. */
  issuedAt: string;
}

export interface ComparisonIndicator {
  id: "poblacion-conectada" | "hospitales-accesibles" | "vias-nivel-3";
  /** Valores estimados "Antes" (sin motobombas) y "Después" (con K). */
  before: number;
  after: number;
  /** Máximo para escalar la barra; before y after están en [0, max]. */
  max: number;
  unit: "personas" | "hospitales" | "vías";
}

export interface SimulationSnapshot {
  maxLevel: FloodLevel;
  ambulanceRoute: RouteResult | null;
  /** Nombre del destino de la ambulancia (hospital), si hay ruta. */
  ambulanceDestinationName?: string;
  /** Solo niveles 2 y 3; un tramo ausente equivale a Nivel 1. */
  edgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  /** Ranking; longitud <= K. */
  pumps: readonly PumpPlacement[];
  incidents: readonly IncidentReport[];
  bulletins: readonly Bulletin[];
  indicators: readonly [
    ComparisonIndicator,
    ComparisonIndicator,
    ComparisonIndicator,
  ];
}

export interface SimulationDataSource {
  getSnapshot(
    scenario: ScenarioId,
    hour: number,
    k: number,
  ): SimulationSnapshot;
}
