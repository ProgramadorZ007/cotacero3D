/**
 * Tipos base del dominio de CotaCero Chiclayo.
 * Solo tipos: sin dependencias de React ni del DOM (apto para /src/engine).
 * Todas las magnitudes numéricas son estimadas; la UI debe mostrar niveles operativos.
 */

/** Nivel operativo: 1 = Normal (verde), 2 = Anegamiento moderado estimado 15–30 cm (ámbar), 3 = Crítico >30 cm, vía bloqueada (rojo). */
export type FloodLevel = 1 | 2 | 3;

/** Coordenada geográfica WGS84 como [lng, lat]. */
export type LngLat = readonly [lng: number, lat: number];

export type NodeId = string;
export type EdgeId = string;
export type CellId = string;

/** Celda de la grilla de simulación de anegamiento. */
export interface GridCell {
  id: CellId;
  /** Índices de fila y columna dentro de la grilla. */
  row: number;
  col: number;
  /** Centro de la celda. */
  center: LngLat;
  /** Elevación del terreno en metros (estimada). */
  elevationM: number;
  /** Profundidad de agua simulada en metros (estimada). Uso interno del motor; no mostrar en UI. */
  waterDepthM: number;
  /** Nivel operativo derivado (estimado). */
  level: FloodLevel;
  /** Factor de depresión del terreno (≥ 0), calibrado por zonas; reemplaza al relieve. */
  depressionFactor?: number;
}

/** Intersección o punto del grafo vial. */
export interface RoadNode {
  id: NodeId;
  position: LngLat;
  /** Elevación en metros (estimada). */
  elevationM: number;
}

/** Tramo vial dirigido entre dos nodos. */
export interface RoadEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId;
  /** Longitud en metros. */
  lengthM: number;
  /** Geometría del tramo (incluye extremos). */
  geometry: readonly LngLat[];
  /** Nivel operativo estimado actual. El nivel 3 implica vía bloqueada. */
  level: FloodLevel;
  /** Nombre de la vía, si se conoce. */
  name?: string;
  /** Velocidad base de la vía en km/h (> 0). */
  baseSpeedKmh?: number;
  /** Celda de la grilla vinculada por el punto medio del tramo. */
  cellId?: CellId;
}

/** Tipo de recurso de respuesta desplegable. */
export type PumpKind = 'motobomba' | 'ambulancia';

/** Ubicación asignada a una motobomba. */
export interface PumpPlacement {
  id: string;
  /** Nodo del grafo donde se ubica. */
  nodeId: NodeId;
  position: LngLat;
  /** Radio de influencia en metros (estimado). */
  radiusM: number;
  /** Reducción estimada de nivel esperada en el área cubierta. */
  expectedLevelReduction: 0 | 1 | 2;
  /** Celdas cubiertas. */
  coveredCellIds: readonly CellId[];
  active: boolean;
}

export type IncidentStatus = 'pendiente' | 'verificado' | 'descartado' | 'resuelto';

/** Reporte ciudadano georreferenciado. */
export interface IncidentReport {
  id: string;
  position: LngLat;
  /** Nodo o tramo más cercano en el grafo, si ya fue asociado. */
  nearestNodeId?: NodeId;
  nearestEdgeId?: EdgeId;
  /** Nivel reportado (percepción ciudadana, no medición). */
  reportedLevel: FloodLevel;
  description?: string;
  /** Marca de tiempo ISO 8601. */
  reportedAt: string;
  status: IncidentStatus;
}

/** Resultado del ruteo seguro sobre el grafo vial. */
export interface RouteResult {
  /** Indica si se halló una ruta que evita vías de Nivel 3. */
  found: boolean;
  origin: NodeId;
  destination: NodeId;
  /** Nodos recorridos en orden. */
  nodeIds: readonly NodeId[];
  /** Tramos recorridos en orden. */
  edgeIds: readonly EdgeId[];
  /** Geometría completa de la ruta. */
  geometry: readonly LngLat[];
  /** Distancia total en metros. */
  distanceM: number;
  /** Tiempo de viaje estimado en segundos. */
  estimatedTimeS: number;
  /** Nivel máximo estimado encontrado en el trayecto. */
  maxLevel: FloodLevel;
}
