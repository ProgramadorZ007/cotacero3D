// Ruteo táctico entre dos puntos y accesibilidad de hospitales. TypeScript puro: sin React ni DOM.
import {
  findSafeRoute,
  indexGraph,
  nearestNode,
  type CellId,
  type EdgeId,
  type FloodLevel,
  type GraphIndex,
  type LngLat,
  type NodeId,
  type RoadEdge,
  type RoadGraph,
} from "../../engine/index";
import type {
  HospitalStatus,
  RouteQuery,
  TacticalRoute,
} from "../simulated/types";
import { UNNAMED_HOSPITAL } from "./ambulanceRoute";
import type { EngineContext } from "./types";

const NO_LEVELS: ReadonlyMap<CellId, FloodLevel> = new Map();
const NO_BLOCKS: ReadonlySet<string> = new Set<string>();

const indexes = new WeakMap<RoadGraph, GraphIndex>();

function graphIndex(graph: RoadGraph): GraphIndex {
  let index = indexes.get(graph);
  if (!index) {
    index = indexGraph(graph);
    indexes.set(graph, index);
  }
  return index;
}

function levelOf(
  edge: RoadEdge,
  levels: ReadonlyMap<CellId, FloodLevel>,
): FloodLevel {
  if (edge.cellId === undefined) return 1;
  return levels.get(edge.cellId) ?? 1;
}

function hospitalName(name: string | undefined): string {
  return name !== undefined && name.trim() !== "" ? name : UNNAMED_HOSPITAL;
}

/** Firma estable de la consulta de ruta para cachés. */
export function routeSignature(route: RouteQuery | null | undefined): string {
  if (!route) return "-";
  const p = (x: LngLat) => `${x[0].toFixed(6)},${x[1].toFixed(6)}`;
  return `${p(route.origin)}>${p(route.destination)}@${route.profile}`;
}

/** Hospitales sin ruta desde `origin` con los niveles y bloqueos dados. */
function unreachableHospitals(
  ctx: EngineContext,
  origin: NodeId,
  levels: ReadonlyMap<CellId, FloodLevel>,
  blockedEdgeIds: ReadonlySet<EdgeId>,
): Set<NodeId> {
  const result = findSafeRoute(ctx.dataset.graph, {
    origin,
    destination: origin,
    cellLevels: levels,
    blockedEdgeIds,
    profile: "ambulance",
    targets: {
      healthCenterNodeIds: ctx.hospitals.map((h) => h.nodeId),
      populationNodeIds: [],
    },
  });
  return new Set<NodeId>(result.ok ? result.value.isolated.healthCenterNodeIds : []);
}

const dryUnreachableByCtx = new WeakMap<EngineContext, Set<NodeId>>();

/** Hospitales que ni en seco tienen ruta desde la base (fuera de la red modelada). Se calcula una vez. */
function dryUnreachable(ctx: EngineContext): Set<NodeId> {
  let set = dryUnreachableByCtx.get(ctx);
  if (!set) {
    set = unreachableHospitals(ctx, ctx.baseNodeId, NO_LEVELS, NO_BLOCKS);
    dryUnreachableByCtx.set(ctx, set);
  }
  return set;
}

/**
 * Accesibilidad estimada de cada hospital desde la base operativa. Un hospital solo se
 * marca aislado si en seco era alcanzable: así la falta de conexión del grafo OSM recortado
 * no se presenta como efecto de la inundación.
 */
export function hospitalStatuses(
  ctx: EngineContext,
  levels: ReadonlyMap<CellId, FloodLevel>,
  blockedEdgeIds: ReadonlySet<EdgeId>,
): HospitalStatus[] {
  if (ctx.hospitals.length === 0) return [];
  const dry = dryUnreachable(ctx);
  const now = unreachableHospitals(ctx, ctx.baseNodeId, levels, blockedEdgeIds);
  return ctx.hospitals.map((h) => {
    const connected = !dry.has(h.nodeId);
    return {
      id: h.facility.id,
      name: hospitalName(h.facility.name),
      position: h.facility.position,
      connected,
      isolated: connected && now.has(h.nodeId),
    };
  });
}

/**
 * Ruta segura (Dijkstra con niveles y bloqueos) frente a la vía directa en seco.
 * Devuelve null si el grafo no tiene nodos.
 */
export function buildTacticalRoute(args: {
  ctx: EngineContext;
  query: RouteQuery;
  levels: ReadonlyMap<CellId, FloodLevel>;
  blockedEdgeIds: ReadonlySet<EdgeId>;
}): TacticalRoute | null {
  const { ctx, query, levels, blockedEdgeIds } = args;
  const graph = ctx.dataset.graph;
  const index = graphIndex(graph);
  const origin = nearestNode(index, query.origin);
  const destination = nearestNode(index, query.destination);
  if (!origin || !destination) return null;

  const safe = findSafeRoute(graph, {
    origin: origin.id,
    destination: destination.id,
    cellLevels: levels,
    blockedEdgeIds,
    profile: query.profile,
    targets: {
      healthCenterNodeIds: ctx.hospitals.map((h) => h.nodeId),
      populationNodeIds: [],
    },
  });
  const direct = findSafeRoute(graph, {
    origin: origin.id,
    destination: destination.id,
    cellLevels: NO_LEVELS,
    blockedEdgeIds: NO_BLOCKS,
    profile: query.profile,
    targets: {
      healthCenterNodeIds: ctx.hospitals.map((h) => h.nodeId),
      populationNodeIds: [],
    },
  });
  if (!safe.ok || !direct.ok) return null;

  const edgeById = new Map(graph.edges.map((e) => [e.id, e] as const));
  let level2EdgeCount = 0;
  for (const id of safe.value.edgeIds) {
    const edge = edgeById.get(id);
    if (edge && levelOf(edge, levels) === 2) level2EdgeCount++;
  }
  let level3AvoidedCount = 0;
  for (const id of direct.value.edgeIds) {
    const edge = edgeById.get(id);
    if (!edge) continue;
    if (blockedEdgeIds.has(id) || levelOf(edge, levels) === 3)
      level3AvoidedCount++;
  }

  // Solo cuentan los hospitales que en seco sí eran alcanzables desde el origen.
  const dryIsolated = new Set<NodeId>(direct.value.isolated.healthCenterNodeIds);
  const isolatedNodes = new Set<NodeId>(
    safe.value.isolated.healthCenterNodeIds.filter((id) => !dryIsolated.has(id)),
  );
  const isolatedHospitalNames = [
    ...new Set(
      ctx.hospitals
        .filter((h) => isolatedNodes.has(h.nodeId))
        .map((h) => hospitalName(h.facility.name)),
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  return {
    profile: query.profile,
    originPoint: origin.position,
    destinationPoint: destination.position,
    found: safe.value.found,
    safeGeometry: safe.value.geometry,
    directGeometry: direct.value.geometry,
    distanceM: safe.value.distanceM,
    timeMin: safe.value.estimatedTimeMin,
    baseTimeMin: safe.value.baseTimeMin,
    delayMin: safe.value.delayMin,
    level2EdgeCount,
    level3AvoidedCount,
    directBlocked: level3AvoidedCount > 0,
    isolatedHospitalNames,
  };
}
