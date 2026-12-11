import type { LngLat, RoadEdge, RoadNode } from '../../types/domain';
import type { RejectedSegment } from '../errors';

export type { RejectedSegment };

/** Tramo vial de entrada (p. ej. una vía de OSM ya parseada). */
export interface RoadSegmentInput {
  id: string;
  coordinates: readonly LngLat[];
  /** true = sentido único (de la primera a la última coordenada). Por defecto bidireccional. */
  oneway?: boolean;
  name?: string;
  /** Velocidad base en km/h (> 0). */
  baseSpeedKmh: number;
}

/** Grafo vial dirigido. */
export interface RoadGraph {
  nodes: readonly RoadNode[];
  edges: readonly RoadEdge[];
  rejected: readonly RejectedSegment[];
}
