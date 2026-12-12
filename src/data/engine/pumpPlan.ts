// Plan de motobombas: se calcula una vez con K = MAX_PUMPS y se recorta a K.
// TypeScript puro: sin React ni DOM.
import {
  MAX_PUMPS,
  indexGraph,
  nearestNode,
  type CellId,
  type EdgeId,
  type FloodLevel,
  type GraphIndex,
  type RoadGraph,
  type PumpOptimizationResult,
  type PumpRankEntry,
} from "../../engine/index";
import type { PumpPlacement } from "../../types/domain";
import type { EngineContext, EngineDeps } from "./types";

export interface PumpPlan {
  result: PumpOptimizationResult; // pumpCount = MAX_PUMPS
}

/** Firma de la entrada del optimizador: niveles de las celdas con tramos + bloqueos ordenados. */
export function planSignature(
  routedCellIds: readonly CellId[],
  levels: ReadonlyMap<CellId, FloodLevel>,
  blockedEdgeIds: readonly EdgeId[],
): string {
  let cells = "";
  for (const id of routedCellIds) cells += levels.get(id) ?? 1;
  const blocked = [...new Set(blockedEdgeIds)].sort();
  return `${cells}|${blocked.join(",")}`;
}

export interface PlanCache {
  get(signature: string): PumpPlan | undefined;
  set(signature: string, plan: PumpPlan): void;
  size(): number;
}

/** Caché LRU: `get` y `set` marcan la entrada como la más reciente. */
export function createPlanCache(maxEntries: number): PlanCache {
  const capacity = Math.max(1, Math.floor(maxEntries));
  const entries = new Map<string, PumpPlan>();
  return {
    get(signature) {
      const plan = entries.get(signature);
      if (plan === undefined) return undefined;
      entries.delete(signature);
      entries.set(signature, plan);
      return plan;
    },
    set(signature, plan) {
      entries.delete(signature);
      entries.set(signature, plan);
      while (entries.size > capacity) {
        const oldest = entries.keys().next();
        if (oldest.done) break;
        entries.delete(oldest.value);
      }
    },
    size() {
      return entries.size;
    },
  };
}

/** Las K primeras celdas del ranking pasan a Nivel 1. No modifica la entrada. */
export function drainCells(
  levels: ReadonlyMap<CellId, FloodLevel>,
  placements: readonly PumpRankEntry[],
  k: number,
): Map<CellId, FloodLevel> {
  const out = new Map<CellId, FloodLevel>(levels);
  const count = Math.max(0, Math.min(Math.floor(k), placements.length));
  for (let i = 0; i < count; i++) out.set(placements[i].cellId, 1);
  return out;
}

const graphIndexes = new WeakMap<RoadGraph, GraphIndex>();

function indexOf(graph: RoadGraph): GraphIndex {
  let index = graphIndexes.get(graph);
  if (!index) {
    index = indexGraph(graph);
    graphIndexes.set(graph, index);
  }
  return index;
}

/** Convierte las K primeras colocaciones del ranking en `PumpPlacement`. */
export function toPumpPlacements(
  placements: readonly PumpRankEntry[],
  k: number,
  ctx: EngineContext,
): PumpPlacement[] {
  const grid = ctx.dataset.grid;
  const index = indexOf(ctx.dataset.graph);
  const cellById = new Map(grid.cells.map((c) => [c.id, c] as const));
  const count = Math.max(0, Math.min(Math.floor(k), placements.length));
  const out: PumpPlacement[] = [];
  for (let i = 0; i < count; i++) {
    const entry = placements[i];
    const cell = cellById.get(entry.cellId);
    if (!cell)
      throw new Error(
        `La celda "${entry.cellId}" del plan no existe en la grilla.`,
      );
    const node = nearestNode(index, cell.center);
    if (!node)
      throw new Error(
        "El grafo vial no tiene nodos: no se puede ubicar la motobomba.",
      );
    const reduction = Math.max(0, Math.min(2, entry.levelBefore - 1)) as
      0 | 1 | 2;
    out.push({
      id: `pump-${entry.rank}`,
      nodeId: node.id,
      position: cell.center,
      radiusM: grid.cellSizeM / 2,
      expectedLevelReduction: reduction,
      coveredCellIds: [entry.cellId],
      active: true,
    });
  }
  return out;
}

// Un caché por par (deps, ctx): las pruebas inyectan `deps` distintas y no deben compartirlo.
const caches = new WeakMap<EngineDeps, WeakMap<EngineContext, PlanCache>>();

function cacheFor(ctx: EngineContext, deps: EngineDeps): PlanCache {
  let byCtx = caches.get(deps);
  if (!byCtx) {
    byCtx = new WeakMap();
    caches.set(deps, byCtx);
  }
  let cache = byCtx.get(ctx);
  if (!cache) {
    cache = createPlanCache(deps.maxPlanCacheEntries);
    byCtx.set(ctx, cache);
  }
  return cache;
}

/**
 * Plan de motobombas para los niveles y bloqueos dados. Reutiliza el caché por firma
 * o llama a `optimizePumps` con `pumpCount = MAX_PUMPS`.
 */
export function getPlan(
  ctx: EngineContext,
  deps: EngineDeps,
  levels: ReadonlyMap<CellId, FloodLevel>,
  blockedEdgeIds: readonly EdgeId[],
): PumpPlan {
  const cache = cacheFor(ctx, deps);
  const signature = planSignature(ctx.routedCellIds, levels, blockedEdgeIds);
  const cached = cache.get(signature);
  if (cached) return cached;

  const result = deps.optimizePumps({
    graph: ctx.dataset.graph,
    cellLevels: levels,
    blockedEdgeIds: new Set<string>(blockedEdgeIds),
    healthCenterNodeIds: ctx.demand.healthCenterNodeIds,
    populationNodes: ctx.demand.populationNodes,
    pumpCount: MAX_PUMPS,
  });
  if (!result.ok) {
    const e = result.error;
    const detail = "reason" in e ? `: ${e.reason}` : "";
    throw new Error(
      `No se pudo calcular el plan de motobombas (${e.kind})${detail}`,
    );
  }
  const plan: PumpPlan = { result: result.value };
  cache.set(signature, plan);
  return plan;
}
