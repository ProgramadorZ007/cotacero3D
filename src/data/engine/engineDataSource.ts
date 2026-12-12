// Fuente_Motor: ensambla el Snapshot con el Motor. TypeScript puro y determinista.
import {
  MAX_PUMPS,
  cellLevelsFromGrid,
  optimizePumps,
  simulateFlood,
  type EdgeId,
  type FloodLevel,
} from "../../engine/index";
import type {
  ScenarioId,
  SimulationDataSource,
  SimulationSnapshot,
} from "../simulated/types";
import { buildAmbulanceRoute } from "./ambulanceRoute";
import { buildBulletins } from "./bulletins";
import { edgeLevelsFor } from "./edgeLevels";
import { buildIndicators } from "./indicators";
import { drainCells, getPlan, toPumpPlacements } from "./pumpPlan";
import { climateFor } from "./scenarios";
import {
  buildTacticalRoute,
  hospitalStatuses,
  routeSignature,
} from "./tacticalRoute";
import type { EngineContext, EngineDeps, SnapshotQuery } from "./types";
import type { PumpRankView, RouteQuery } from "../simulated/types";

export const MAX_HOUR = 48;
export const SNAPSHOT_CACHE_SIZE = 16;
const DEFAULT_PLAN_CACHE_ENTRIES = 32;

export interface EngineSimulator {
  snapshot(query: SnapshotQuery): SimulationSnapshot;
}

function normalizeInt(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(0, Math.trunc(value)));
}

function blockedSignature(ids: readonly EdgeId[]): string {
  return [...new Set(ids)].sort().join(",");
}

function baseTimeMs(ctx: EngineContext): number {
  const first = ctx.weather.times[0];
  const fromWeather = first === undefined ? NaN : Date.parse(`${first}Z`);
  if (Number.isFinite(fromWeather)) return fromWeather;
  const fromDataset = Date.parse(ctx.dataset.generatedAt);
  return Number.isFinite(fromDataset) ? fromDataset : 0;
}

function maxOf(levels: ReadonlyMap<EdgeId, FloodLevel>): FloodLevel {
  let max: FloodLevel = 1;
  for (const level of levels.values()) if (level > max) max = level;
  return max;
}

export function createEngineSimulator(
  ctx: EngineContext,
  deps?: Partial<EngineDeps>,
): EngineSimulator {
  const fullDeps: EngineDeps = {
    optimizePumps: deps?.optimizePumps ?? optimizePumps,
    maxPlanCacheEntries:
      deps?.maxPlanCacheEntries ?? DEFAULT_PLAN_CACHE_ENTRIES,
  };
  const cache = new Map<string, SimulationSnapshot>();
  const baseMs = baseTimeMs(ctx);

  const cellById = new Map(ctx.dataset.grid.cells.map((c) => [c.id, c] as const));

  function compute(
    scenario: ScenarioId,
    hour: number,
    k: number,
    blockedIds: readonly EdgeId[],
    routeQuery: RouteQuery | null,
  ): SimulationSnapshot {
    const graph = ctx.dataset.graph;
    const blocked = new Set<EdgeId>(blockedIds);

    const climate = climateFor(scenario, hour, ctx.weather);
    const flood = simulateFlood(ctx.dataset.grid, climate);
    if (!flood.ok) {
      throw new Error(
        `No se pudo simular la inundación (${flood.error.kind}).`,
      );
    }
    const grid = flood.value;
    const beforeLevels = cellLevelsFromGrid(grid);
    const before = edgeLevelsFor(graph, grid, beforeLevels);

    const plan = getPlan(ctx, fullDeps, beforeLevels, blockedIds);
    const placements = plan.result.placements;
    const afterLevels = drainCells(beforeLevels, placements, k);
    const after = edgeLevelsFor(graph, grid, afterLevels);

    const route = buildAmbulanceRoute({
      ctx,
      afterLevels,
      blockedEdgeIds: blocked,
    });
    const indicators = buildIndicators({
      ctx,
      plan,
      k,
      beforeLevels,
      afterLevels,
      beforeEdgeLevels: before.sparse,
      afterEdgeLevels: after.sparse,
      blockedEdgeIds: blocked,
    });

    const maxLevel: FloodLevel =
      blockedIds.length > 0 ? 3 : maxOf(before.sparse);

    const count = Math.max(0, Math.min(k, placements.length));
    const pumpRanking: PumpRankView[] = [];
    for (let i = 0; i < count; i++) {
      const entry = placements[i];
      const cell = cellById.get(entry.cellId);
      if (!cell) continue;
      pumpRanking.push({
        rank: entry.rank,
        cellId: entry.cellId,
        position: cell.center,
        levelBefore: entry.levelBefore,
        reconnectedPopulation: entry.estimatedReconnectedPopulation,
        cumulativePopulation: entry.cumulativeEstimatedReconnectedPopulation,
        affectedEdgeCount: entry.affectedEdgeCount,
      });
    }

    const rain = climate.precipitationMm;
    const tacticalRoute =
      routeQuery === null
        ? null
        : buildTacticalRoute({
            ctx,
            query: routeQuery,
            levels: afterLevels,
            blockedEdgeIds: blocked,
          });

    return {
      maxLevel,
      ambulanceRoute: route.route,
      ...(route.destinationName !== undefined
        ? { ambulanceDestinationName: route.destinationName }
        : {}),
      edgeLevels: after.sparse,
      edgeLevelsBefore: before.sparse,
      pumps: toPumpPlacements(placements, k, ctx),
      pumpRanking,
      incidents: [],
      bulletins: buildBulletins(ctx, after.sparse, hour, baseMs),
      indicators,
      rainMmH: rain.length > 0 ? rain[rain.length - 1] : 0,
      tacticalRoute,
      hospitals: hospitalStatuses(ctx, afterLevels, blocked),
    };
  }

  return {
    snapshot(query) {
      const hour = normalizeInt(query.hour, MAX_HOUR);
      const k = normalizeInt(query.k, MAX_PUMPS);
      const routeQuery = query.route ?? null;
      const key = `${query.scenario}|${hour}|${k}|${blockedSignature(query.blockedEdgeIds)}|${routeSignature(routeQuery)}`;
      const hit = cache.get(key);
      if (hit) {
        cache.delete(key);
        cache.set(key, hit);
        return hit;
      }
      const snapshot = compute(
        query.scenario,
        hour,
        k,
        query.blockedEdgeIds,
        routeQuery,
      );
      cache.set(key, snapshot);
      while (cache.size > SNAPSHOT_CACHE_SIZE) {
        const oldest = cache.keys().next();
        if (oldest.done) break;
        cache.delete(oldest.value);
      }
      return snapshot;
    },
  };
}

/** Adaptador al contrato `SimulationDataSource` (sin parámetro de bloqueos). */
export function createEngineDataSource(
  simulator: EngineSimulator,
  blockedEdgeIds: readonly EdgeId[] = [],
): SimulationDataSource {
  return {
    getSnapshot(scenario, hour, k) {
      return simulator.snapshot({ scenario, hour, k, blockedEdgeIds });
    },
  };
}
