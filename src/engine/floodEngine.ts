import type { EdgeId, FloodLevel, GridCell } from '../types/domain';
import type { Grid } from './data/buildGrid';
import { err, ok, type Result } from './result';
import type { EngineError } from './errors';
import type { RoadGraph } from './graph/types';
import { depthToLevel } from './levels';

/** Coeficiente mínimo de escorrentía con suelo seco. */
export const C_MIN = 0.2;
/** Ganancia de la profundidad por factor de depresión. */
export const GAIN = 4;

export interface ClimateScenario {
  /** Precipitación por hora (mm), >= 0. */
  precipitationMm: readonly number[];
  /** Saturación del suelo por hora, 0..1, misma longitud. */
  saturation: readonly number[];
  /** Drenaje (mm/h), >= 0. */
  drainageMmH: number;
}

function invalid(reason: string): Result<Grid, EngineError> {
  return err({ kind: 'INVALID_SCENARIO', reason });
}

function validateScenario(s: ClimateScenario): string | undefined {
  if (s.precipitationMm.length !== s.saturation.length) {
    return 'precipitación y saturación tienen distinta longitud';
  }
  if (!Number.isFinite(s.drainageMmH) || s.drainageMmH < 0) {
    return 'el drenaje debe ser finito y >= 0';
  }
  for (const p of s.precipitationMm) {
    if (!Number.isFinite(p) || p < 0) return 'la precipitación debe ser finita y >= 0';
  }
  for (const sat of s.saturation) {
    if (!Number.isFinite(sat) || sat < 0 || sat > 1) {
      return 'la saturación debe ser finita y estar en [0, 1]';
    }
  }
  return undefined;
}

export function simulateFlood(grid: Grid, scenario: ClimateScenario): Result<Grid, EngineError> {
  const problem = validateScenario(scenario);
  if (problem !== undefined) return invalid(problem);

  let storage = 0;
  let peak = 0;
  for (let h = 0; h < scenario.precipitationMm.length; h++) {
    const c = C_MIN + (1 - C_MIN) * scenario.saturation[h];
    storage = Math.max(0, storage + scenario.precipitationMm[h] * c - scenario.drainageMmH);
    if (storage > peak) peak = storage;
  }
  const baseDepthM = peak / 1000;

  const cells: GridCell[] = grid.cells.map((cell) => {
    const waterDepthM = baseDepthM * (1 + GAIN * (cell.depressionFactor ?? 0));
    return { ...cell, waterDepthM, level: depthToLevel(waterDepthM) };
  });
  return ok({ ...grid, cells });
}

export interface FloodedGraph {
  graph: RoadGraph;
  uncoveredEdgeIds: readonly EdgeId[];
}

export function applyFloodToGraph(graph: RoadGraph, grid: Grid): FloodedGraph {
  const levels = new Map<string, FloodLevel>();
  for (const cell of grid.cells) levels.set(cell.id, cell.level);

  const uncoveredEdgeIds: EdgeId[] = [];
  const edges = graph.edges.map((edge) => {
    const level = edge.cellId === undefined ? undefined : levels.get(edge.cellId);
    if (level === undefined) {
      uncoveredEdgeIds.push(edge.id);
      return { ...edge, level: 1 as FloodLevel };
    }
    return { ...edge, level };
  });
  return { graph: { ...graph, edges }, uncoveredEdgeIds };
}
