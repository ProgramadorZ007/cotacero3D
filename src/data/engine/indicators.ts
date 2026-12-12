// Indicadores Antes/Después calculados con el Motor. TypeScript puro: sin React ni DOM.
import {
  findSafeRoute,
  type CellId,
  type EdgeId,
  type FloodLevel,
  type NodeId,
} from "../../engine/index";
import type { SimulationSnapshot } from "../simulated/types";
import type { PumpPlan } from "./pumpPlan";
import type { EngineContext } from "./types";

export interface BuildIndicatorsArgs {
  ctx: EngineContext;
  plan: PumpPlan;
  k: number;
  beforeLevels: ReadonlyMap<CellId, FloodLevel>;
  afterLevels: ReadonlyMap<CellId, FloodLevel>;
  beforeEdgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  afterEdgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  blockedEdgeIds: ReadonlySet<EdgeId>;
}

function clampInt(value: number, max: number): number {
  const v = Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(max, Math.max(0, v));
}

/** Hospitales cuyo nodo es alcanzable desde la base con el perfil `ambulance`. */
function countReachableHospitals(
  ctx: EngineContext,
  levels: ReadonlyMap<CellId, FloodLevel>,
  blockedEdgeIds: ReadonlySet<EdgeId>,
): number {
  if (ctx.hospitals.length === 0) return 0;
  const result = findSafeRoute(ctx.dataset.graph, {
    origin: ctx.baseNodeId,
    destination: ctx.baseNodeId,
    cellLevels: levels,
    blockedEdgeIds,
    profile: "ambulance",
    targets: {
      healthCenterNodeIds: ctx.hospitals.map((h) => h.nodeId),
      populationNodeIds: [],
    },
  });
  if (!result.ok) {
    throw new Error(
      `No se pudo calcular la accesibilidad a hospitales (${result.error.kind}).`,
    );
  }
  const isolated = new Set<NodeId>(result.value.isolated.healthCenterNodeIds);
  return ctx.hospitals.filter((h) => !isolated.has(h.nodeId)).length;
}

/** Tramos en Nivel 3 unidos a los bloqueos por reporte (sin duplicados). */
function countLevel3OrBlocked(
  edgeLevels: ReadonlyMap<EdgeId, FloodLevel>,
  blockedEdgeIds: ReadonlySet<EdgeId>,
): number {
  const union = new Set<EdgeId>(blockedEdgeIds);
  for (const [id, level] of edgeLevels) if (level === 3) union.add(id);
  return union.size;
}

export function buildIndicators(
  args: BuildIndicatorsArgs,
): SimulationSnapshot["indicators"] {
  const {
    ctx,
    plan,
    k,
    beforeLevels,
    afterLevels,
    beforeEdgeLevels,
    afterEdgeLevels,
    blockedEdgeIds,
  } = args;

  // Población conectada.
  const { before, placements } = plan.result;
  const popBefore = before.estimatedConnectedPopulation;
  const count = Math.max(0, Math.min(Math.floor(k), placements.length));
  const popAfter =
    count === 0
      ? popBefore
      : popBefore + placements[count - 1].cumulativeEstimatedReconnectedPopulation;
  const popMax = Math.max(0, Math.round(ctx.baseline.connectedPopulation));

  // Hospitales accesibles.
  const hospMax = Math.max(0, ctx.baseline.reachableHospitals);
  const hospBefore = countReachableHospitals(ctx, beforeLevels, blockedEdgeIds);
  const hospAfter =
    count === 0
      ? hospBefore
      : countReachableHospitals(ctx, afterLevels, blockedEdgeIds);

  // Vías en Nivel 3 o bloqueadas.
  const viasMax = Math.max(0, ctx.baseline.edgeCount);
  const viasBefore = countLevel3OrBlocked(beforeEdgeLevels, blockedEdgeIds);
  const viasAfter =
    count === 0
      ? viasBefore
      : countLevel3OrBlocked(afterEdgeLevels, blockedEdgeIds);

  return [
    {
      id: "poblacion-conectada",
      before: clampInt(popBefore, popMax),
      after: clampInt(popAfter, popMax),
      max: popMax,
      unit: "personas",
    },
    {
      id: "hospitales-accesibles",
      before: clampInt(hospBefore, hospMax),
      after: clampInt(hospAfter, hospMax),
      max: hospMax,
      unit: "hospitales",
    },
    {
      id: "vias-nivel-3",
      before: clampInt(viasBefore, viasMax),
      after: clampInt(viasAfter, viasMax),
      max: viasMax,
      unit: "vías",
    },
  ];
}
