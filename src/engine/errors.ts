/** Segmento descartado al construir el grafo vial. */
export interface RejectedSegment {
  id: string;
  reason: 'TOO_FEW_VERTICES' | 'OUT_OF_WGS84_RANGE';
}

export type EngineError =
  | { kind: 'EMPTY_GRAPH'; rejected: readonly RejectedSegment[] }
  | { kind: 'INVALID_BBOX'; reason: string }
  | { kind: 'INVALID_ZONE'; zone: string; reason: string }
  | { kind: 'INVALID_DATASET'; field: string; reason: string }
  | { kind: 'INVALID_WEATHER'; reason: string }
  | { kind: 'INVALID_SCENARIO'; reason: string }
  | { kind: 'OVERPASS_PARSE'; reason: string }
  | { kind: 'UNKNOWN_NODE'; nodeId: string }
  | { kind: 'INVALID_INPUT'; reason: string };
