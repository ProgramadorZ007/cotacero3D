// Ruta de ambulancia desde la Base_Operativa al Hospital_Destino de menor tiempo estimado.
import {
  findSafeRoute,
  haversineM,
  type CellId,
  type EdgeId,
  type FloodLevel,
  type HealthFacility,
  type NodeId,
  type SafeRoute,
} from "../../engine/index";
import type { RouteResult } from "../../types/domain";
import type { EngineContext } from "./types";

export const UNNAMED_HOSPITAL = "Hospital sin nombre";

export interface AmbulanceRouteResult {
  route: RouteResult | null;
  destinationName?: string;
  reachableHospitalCount: number;
}

function facilityName(facility: HealthFacility): string {
  const name = facility.name;
  return name !== undefined && name.trim() !== "" ? name : UNNAMED_HOSPITAL;
}

export function buildAmbulanceRoute(args: {
  ctx: EngineContext;
  afterLevels: ReadonlyMap<CellId, FloodLevel>;
  blockedEdgeIds: ReadonlySet<EdgeId>;
}): AmbulanceRouteResult {
  const { ctx, afterLevels, blockedEdgeIds } = args;
  if (ctx.hospitals.length === 0)
    return { route: null, reachableHospitalCount: 0 };

  // Un candidato por nodo destino (primer establecimiento), orden estable por id de nodo.
  const byNode = new Map<NodeId, HealthFacility>();
  for (const h of ctx.hospitals)
    if (!byNode.has(h.nodeId)) byNode.set(h.nodeId, h.facility);
  const nodeIds = [...byNode.keys()].sort();

  let best: { route: SafeRoute; nodeId: NodeId } | null = null;
  let reachableHospitalCount = 0;

  nodeIds.forEach((destination, i) => {
    const result = findSafeRoute(ctx.dataset.graph, {
      origin: ctx.baseNodeId,
      destination,
      cellLevels: afterLevels,
      blockedEdgeIds,
      profile: "ambulance",
      ...(i === 0
        ? { targets: { healthCenterNodeIds: nodeIds, populationNodeIds: [] } }
        : {}),
    });
    if (!result.ok) return;
    if (i === 0) {
      const isolated = new Set<NodeId>(
        result.value.isolated.healthCenterNodeIds,
      );
      reachableHospitalCount = nodeIds.filter((id) => !isolated.has(id)).length;
    }
    if (!result.value.found) return;
    if (
      best === null ||
      result.value.estimatedTimeS < best.route.estimatedTimeS
    ) {
      best = { route: result.value, nodeId: destination };
    }
  });

  const chosen = best as { route: SafeRoute; nodeId: NodeId } | null;
  if (chosen !== null) {
    const facility = byNode.get(chosen.nodeId);
    return {
      route: chosen.route,
      destinationName: facility ? facilityName(facility) : UNNAMED_HOSPITAL,
      reachableHospitalCount,
    };
  }

  // Ningún hospital alcanzable: destino en línea recta, sin recorrido.
  const origin = ctx.dataset.graph.nodes.find((n) => n.id === ctx.baseNodeId);
  let nearest = nodeIds[0];
  if (origin) {
    let bestDist = Infinity;
    for (const id of nodeIds) {
      const facility = byNode.get(id);
      if (!facility) continue;
      const d = haversineM(origin.position, facility.position);
      if (d < bestDist) {
        bestDist = d;
        nearest = id;
      }
    }
  }
  const facility = byNode.get(nearest);
  return {
    route: {
      found: false,
      origin: ctx.baseNodeId,
      destination: nearest,
      nodeIds: [],
      edgeIds: [],
      geometry: [],
      distanceM: 0,
      estimatedTimeS: 0,
      maxLevel: 1,
    },
    destinationName: facility ? facilityName(facility) : UNNAMED_HOSPITAL,
    reachableHospitalCount,
  };
}
