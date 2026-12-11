import type { LngLat, NodeId, RoadEdge, RoadNode } from '../../types/domain';
import type { EngineError } from '../errors';
import { isValidWgs84, polylineLengthM } from '../geo';
import { err, ok, type Result } from '../result';
import type { RejectedSegment, RoadGraph, RoadSegmentInput } from './types';

const COORD_DECIMALS = 7;

function coordKey(p: LngLat): string {
  return `${p[0].toFixed(COORD_DECIMALS)},${p[1].toFixed(COORD_DECIMALS)}`;
}

function normalizeCoord(p: LngLat): LngLat {
  return [Number(p[0].toFixed(COORD_DECIMALS)), Number(p[1].toFixed(COORD_DECIMALS))];
}

function rejectionReason(seg: RoadSegmentInput): RejectedSegment['reason'] | undefined {
  if (seg.coordinates.length < 2) return 'TOO_FEW_VERTICES';
  if (!seg.coordinates.every(isValidWgs84)) return 'OUT_OF_WGS84_RANGE';
  return undefined;
}

/**
 * Construye el grafo vial a partir de tramos. Determinista: ids de nodo `n{k}` por orden de
 * primera aparición de cada extremo, ids de arista `e{k}` por orden de creación.
 */
export function buildRoadGraph(segments: readonly RoadSegmentInput[]): Result<RoadGraph, EngineError> {
  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];
  const rejected: RejectedSegment[] = [];
  const nodeByKey = new Map<string, NodeId>();

  const nodeIdFor = (p: LngLat): NodeId => {
    const key = coordKey(p);
    const existing = nodeByKey.get(key);
    if (existing !== undefined) return existing;
    const id = `n${nodes.length}`;
    nodeByKey.set(key, id);
    nodes.push({ id, position: normalizeCoord(p), elevationM: 0 });
    return id;
  };

  const makeEdge = (seg: RoadSegmentInput, geometry: readonly LngLat[], from: NodeId, to: NodeId): RoadEdge => {
    const edge: RoadEdge = {
      id: `e${edges.length}`,
      from,
      to,
      lengthM: polylineLengthM(geometry),
      geometry,
      level: 1,
      baseSpeedKmh: seg.baseSpeedKmh,
    };
    if (seg.name !== undefined) edge.name = seg.name;
    return edge;
  };

  for (const seg of segments) {
    const reason = rejectionReason(seg);
    if (reason !== undefined) {
      rejected.push({ id: seg.id, reason });
      continue;
    }
    const geometry = [...seg.coordinates];
    const from = nodeIdFor(geometry[0]);
    const to = nodeIdFor(geometry[geometry.length - 1]);
    edges.push(makeEdge(seg, geometry, from, to));
    if (seg.oneway !== true) {
      edges.push(makeEdge(seg, [...geometry].reverse(), to, from));
    }
  }

  if (edges.length === 0) {
    return err({ kind: 'EMPTY_GRAPH', rejected });
  }
  return ok({ nodes, edges, rejected });
}
