import type { FloodLevel, LngLat, NodeId, RouteResult } from '../types/domain';
import type { EngineError } from './errors';
import type { RoadGraph } from './graph/types';
import { err, ok, type Result } from './result';
import {
  edgeLevel,
  getRoutingNet,
  makeBaseEdgeCost,
  makeEdgeCost,
  search,
  type CellLevels,
  type MobilityProfile,
  type NetEdge,
} from './routingCore';

/** Nodos de interés para detectar aislamiento. */
export interface RouteTargets {
  healthCenterNodeIds: readonly NodeId[];
  populationNodeIds: readonly NodeId[];
}

export interface SafeRouteRequest {
  origin: NodeId;
  destination: NodeId;
  /** Nivel operativo estimado por celda (ausente = Nivel 1). */
  cellLevels: CellLevels;
  /** Aristas bloqueadas externamente (reportes ciudadanos de M4). */
  blockedEdgeIds: ReadonlySet<string>;
  profile: MobilityProfile;
  /** Si se entrega, se informan los que no son alcanzables desde el origen. */
  targets?: RouteTargets;
}

export interface SafeRoute extends RouteResult {
  profile: MobilityProfile;
  /** Tiempo estimado en minutos; null si no hay ruta. */
  estimatedTimeMin: number | null;
  /** Tiempo estimado sin inundación ni bloqueos, en minutos; null si no hay ruta ni en condiciones normales. */
  baseTimeMin: number | null;
  /** Retraso estimado (estimado menos base) en minutos; null si falta alguno. */
  delayMin: number | null;
  /** Objetivos sin ruta válida desde el origen, ordenados por id. */
  isolated: RouteTargets;
}

function unreachable(
  ids: readonly NodeId[] | undefined,
  net: ReturnType<typeof getRoutingNet>,
  dist: Float64Array,
): NodeId[] {
  const out = new Set<NodeId>();
  for (const id of ids ?? []) {
    const idx = net.indexById.get(id);
    if (idx === undefined || dist[idx] === Infinity) out.add(id);
  }
  return [...out].sort();
}

/**
 * Ruta de menor tiempo estimado con Dijkstra.
 * Nivel 3 y `blockedEdgeIds` bloquean la arista; Nivel 2 multiplica el tiempo según el perfil.
 */
export function findSafeRoute(graph: RoadGraph, req: SafeRouteRequest): Result<SafeRoute, EngineError> {
  const net = getRoutingNet(graph);
  const origin = net.indexById.get(req.origin);
  if (origin === undefined) return err({ kind: 'UNKNOWN_NODE', nodeId: req.origin });
  const destination = net.indexById.get(req.destination);
  if (destination === undefined) return err({ kind: 'UNKNOWN_NODE', nodeId: req.destination });

  const cost = makeEdgeCost(req.profile, (edge) => edgeLevel(edge, req.cellLevels), req.blockedEdgeIds);
  const hasTargets = req.targets !== undefined;
  // Con objetivos hay que explorar todo lo alcanzable; sin ellos basta llegar al destino.
  const tree = search(net, [origin], cost, 'forward', hasTargets ? undefined : destination);
  const baseTree = search(net, [origin], makeBaseEdgeCost(req.profile), 'forward', destination);

  const timeS = tree.dist[destination];
  const baseS = baseTree.dist[destination];
  const found = timeS !== Infinity;
  const baseTimeMin = baseS === Infinity ? null : baseS / 60;

  const isolated: RouteTargets = {
    healthCenterNodeIds: unreachable(req.targets?.healthCenterNodeIds, net, tree.dist),
    populationNodeIds: unreachable(req.targets?.populationNodeIds, net, tree.dist),
  };

  if (!found) {
    return ok({
      found: false,
      origin: req.origin,
      destination: req.destination,
      nodeIds: [],
      edgeIds: [],
      geometry: [],
      distanceM: 0,
      estimatedTimeS: 0,
      maxLevel: 1,
      profile: req.profile,
      estimatedTimeMin: null,
      baseTimeMin,
      delayMin: null,
      isolated,
    });
  }

  const pathEdges: NetEdge[] = [];
  for (let at = destination; at !== origin; ) {
    const ne = net.edges[tree.via[at]];
    pathEdges.push(ne);
    at = ne.from;
  }
  pathEdges.reverse();

  const nodeIds: NodeId[] = [req.origin];
  const edgeIds: string[] = [];
  const geometry: LngLat[] = [];
  let distanceM = 0;
  let maxLevel: FloodLevel = 1;
  for (const ne of pathEdges) {
    nodeIds.push(net.nodeIds[ne.to]);
    edgeIds.push(ne.edge.id);
    distanceM += ne.edge.lengthM;
    const level = edgeLevel(ne.edge, req.cellLevels);
    if (level > maxLevel) maxLevel = level;
    geometry.push(...(geometry.length === 0 ? ne.edge.geometry : ne.edge.geometry.slice(1)));
  }

  const estimatedTimeMin = timeS / 60;
  return ok({
    found: true,
    origin: req.origin,
    destination: req.destination,
    nodeIds,
    edgeIds,
    geometry,
    distanceM,
    estimatedTimeS: timeS,
    maxLevel,
    profile: req.profile,
    estimatedTimeMin,
    baseTimeMin,
    delayMin: baseTimeMin === null ? null : Math.max(0, estimatedTimeMin - baseTimeMin),
    isolated,
  });
}
