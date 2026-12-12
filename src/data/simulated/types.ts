import type {
  CellId,
  FloodLevel,
  RouteResult,
  PumpPlacement,
  IncidentReport,
  EdgeId,
  LngLat,
} from "../../types/domain";

export type ScenarioId =
  "pronostico-48h" | "tormenta-moderada" | "nino-costero";
export type ViewMode = "operador" | "ciudadano";
/** Pestañas del Operador COER (las 4 primeras) y del Ciudadano (las 2 últimas). */
export type TabId =
  | "motobombas"
  | "rutas"
  | "triaje"
  | "alertas"
  | "mapa"
  | "reportar";

/** Perfil de movilidad del ruteo táctico (mismos valores que el motor). */
export type RouteProfileId = "ambulance" | "rescue_vehicle" | "pedestrian";

/** Origen y destino elegidos en la UI; el motor los ajusta al nodo vial más cercano. */
export interface RouteQuery {
  origin: LngLat;
  destination: LngLat;
  profile: RouteProfileId;
}

/** Resultado del ruteo táctico entre dos puntos. Todas las cifras son estimadas. */
export interface TacticalRoute {
  profile: RouteProfileId;
  /** Puntos ajustados al grafo vial. */
  originPoint: LngLat;
  destinationPoint: LngLat;
  /** true si existe una ruta que evita vías en Nivel 3 y bloqueos. */
  found: boolean;
  /** Ruta segura recalculada (vacía si no hay). */
  safeGeometry: readonly LngLat[];
  /** Ruta directa en vía seca, sin considerar la inundación. */
  directGeometry: readonly LngLat[];
  distanceM: number;
  /** Tiempo estimado en ruta segura, en minutos. */
  timeMin: number | null;
  /** Tiempo estimado por la vía directa en seco, en minutos. */
  baseTimeMin: number | null;
  /** Tiempo adicional estimado respecto de la vía directa en seco. */
  delayMin: number | null;
  /** Tramos en Nivel 2 que atraviesa la ruta segura. */
  level2EdgeCount: number;
  /** Tramos de la vía directa en Nivel 3 o bloqueados que la ruta segura evita. */
  level3AvoidedCount: number;
  /** true si la vía directa cruza tramos en Nivel 3 o bloqueados. */
  directBlocked: boolean;
  /** Hospitales sin ruta viable desde el origen. */
  isolatedHospitalNames: readonly string[];
}

/** Hospital con su accesibilidad estimada desde la base operativa. */
export interface HospitalStatus {
  id: string;
  name: string;
  position: LngLat;
  /** Alcanzable en seco: si es false, el hospital queda fuera de la red vial modelada (OSM recortado). */
  connected: boolean;
  /** Alcanzable en seco pero no con la inundación y los bloqueos actuales. */
  isolated: boolean;
}

/** Entrada del ranking de motobombas para la UI. */
export interface PumpRankView {
  rank: number;
  cellId: CellId;
  position: LngLat;
  levelBefore: FloodLevel;
  /** Población estimada reconectada por esta unidad. */
  reconnectedPopulation: number;
  /** Población estimada reconectada acumulada hasta esta unidad. */
  cumulativePopulation: number;
  affectedEdgeCount: number;
}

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
  /** Solo niveles 2 y 3, con las K motobombas; un tramo ausente equivale a Nivel 1. */
  edgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  /** Niveles por tramo sin motobombas (vista "Sin bombas"). */
  edgeLevelsBefore?: ReadonlyMap<EdgeId, FloodLevel>;
  /** Ranking; longitud <= K. */
  pumps: readonly PumpPlacement[];
  /** Ranking detallado de motobombas (motor); longitud <= K. */
  pumpRanking?: readonly PumpRankView[];
  incidents: readonly IncidentReport[];
  bulletins: readonly Bulletin[];
  indicators: readonly [
    ComparisonIndicator,
    ComparisonIndicator,
    ComparisonIndicator,
  ];
  /** Lluvia estimada en la hora consultada (mm/h). */
  rainMmH?: number;
  /** Ruta táctica solicitada por la UI; null si no se pidió o no aplica. */
  tacticalRoute?: TacticalRoute | null;
  /** Accesibilidad estimada de cada hospital desde la base operativa. */
  hospitals?: readonly HospitalStatus[];
}

export interface SimulationDataSource {
  getSnapshot(
    scenario: ScenarioId,
    hour: number,
    k: number,
  ): SimulationSnapshot;
}
