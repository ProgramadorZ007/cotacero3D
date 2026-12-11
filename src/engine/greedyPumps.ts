import type { CellId, FloodLevel, NodeId } from '../types/domain';
import type { EngineError } from './errors';
import type { RoadGraph } from './graph/types';
import { err, ok, type Result } from './result';
import {
  edgeLevel,
  getRoutingNet,
  makeEdgeCost,
  search,
  type CellLevels,
  type MobilityProfile,
  type RoutingNet,
} from './routingCore';

export const MAX_PUMPS = 10;
/** Ahorros de tiempo menores que esto (persona-segundos) se consideran ruido numérico. */
const TIME_EPSILON_S = 1e-6;

/** Población estimada asociada a un nodo del grafo. */
export interface PopulationNode {
  nodeId: NodeId;
  /** Personas estimadas (≥ 0). */
  population: number;
}

export interface PumpOptimizationInput {
  graph: RoadGraph;
  /** Nivel operativo estimado por celda (ausente = Nivel 1). */
  cellLevels: CellLevels;
  blockedEdgeIds: ReadonlySet<string>;
  healthCenterNodeIds: readonly NodeId[];
  populationNodes: readonly PopulationNode[];
  /** Motobombas disponibles, entero entre 0 y 10. */
  pumpCount: number;
  /** Perfil con el que se mide la conectividad. Por defecto `ambulance`. */
  profile?: MobilityProfile;
}

export interface PumpRankEntry {
  /** Posición en el ranking, desde 1. */
  rank: number;
  cellId: CellId;
  /** Nivel de la celda antes de colocar la motobomba. */
  levelBefore: FloodLevel;
  /** Población estimada reconectada con algún centro de salud por esta unidad. */
  estimatedReconnectedPopulation: number;
  /** Ahorro de tiempo estimado, en personas-minuto, para la población ya conectada. */
  estimatedTimeSavedPersonMin: number;
  /** Población estimada reconectada acumulada hasta esta unidad. */
  cumulativeEstimatedReconnectedPopulation: number;
  /** Aristas del grafo vinculadas a la celda. */
  affectedEdgeCount: number;
  justification: string;
}

export interface PumpStateSummary {
  estimatedConnectedPopulation: number;
  estimatedReachableHealthCenters: number;
  /** Promedio ponderado del traslado estimado de la cohorte conectada en el estado Antes; null si es vacía. */
  estimatedAverageTransferMin: number | null;
}

export interface PumpOptimizationResult {
  requested: number;
  placements: readonly PumpRankEntry[];
  /** Unidades que no se asignaron por no aportar mejora. */
  unassigned: number;
  estimatedTotalPopulation: number;
  before: PumpStateSummary;
  after: PumpStateSummary;
  /** Reducción estimada del tiempo promedio de traslado (Antes menos Después); null si no aplica. */
  estimatedAverageTransferReductionMin: number | null;
}

interface Evaluation {
  connectedPopulation: number;
  /** Niveles de celda con los que se calculó el estado. */
  levels: ReadonlyMap<CellId, FloodLevel>;
  /** Distancia en segundos al centro de salud más cercano, por índice de nodo. */
  dist: Float64Array;
}

function validate(input: PumpOptimizationInput): EngineError | undefined {
  const k = input.pumpCount;
  if (!Number.isInteger(k) || k < 0 || k > MAX_PUMPS) {
    return { kind: 'INVALID_INPUT', reason: `pumpCount debe ser un entero entre 0 y ${MAX_PUMPS}` };
  }
  for (const p of input.populationNodes) {
    if (!Number.isFinite(p.population) || p.population < 0) {
      return { kind: 'INVALID_INPUT', reason: `Población inválida en el nodo ${p.nodeId}` };
    }
  }
  return undefined;
}

function fmt(n: number): string {
  return Math.round(n).toLocaleString('es-PE');
}

function uniqueIndexes(net: RoutingNet, ids: readonly NodeId[]): number[] {
  const out = new Set<number>();
  for (const id of ids) {
    const idx = net.indexById.get(id);
    if (idx !== undefined) out.add(idx);
  }
  return [...out].sort((a, b) => a - b);
}

/** Persona-segundos ahorrados entre dos estados, sobre la población ya conectada en el primero. */
function timeSaved(
  populated: readonly number[],
  population: Float64Array,
  from: Float64Array,
  to: Float64Array,
): number {
  let saved = 0;
  for (const i of populated) {
    if (from[i] !== Infinity && to[i] !== Infinity) saved += population[i] * (from[i] - to[i]);
  }
  return saved;
}

/** Centros de salud a los que llega al menos un nodo poblacional con el estado de niveles dado. */
function reachableHealthCenters(
  net: RoutingNet,
  input: PumpOptimizationInput,
  levels: ReadonlyMap<CellId, FloodLevel>,
  populated: readonly number[],
): number {
  const cost = makeEdgeCost(
    input.profile ?? 'ambulance',
    (edge) => edgeLevel(edge, levels),
    input.blockedEdgeIds,
  );
  let count = 0;
  for (const source of uniqueIndexes(net, input.healthCenterNodeIds)) {
    const { dist } = search(net, [source], cost, 'reverse');
    if (populated.some((i) => dist[i] !== Infinity)) count++;
  }
  return count;
}

function summarize(
  net: RoutingNet,
  input: PumpOptimizationInput,
  state: Evaluation,
  baseline: Evaluation,
  population: Float64Array,
  populated: readonly number[],
): PumpStateSummary {
  // La cohorte es la población conectada en el estado Antes, para comparar a las mismas personas.
  let cohort = 0;
  let weighted = 0;
  for (const i of populated) {
    if (baseline.dist[i] !== Infinity && state.dist[i] !== Infinity) {
      cohort += population[i];
      weighted += population[i] * state.dist[i];
    }
  }
  return {
    estimatedConnectedPopulation: state.connectedPopulation,
    estimatedReachableHealthCenters: reachableHealthCenters(net, input, state.levels, populated),
    estimatedAverageTransferMin: cohort > 0 ? weighted / cohort / 60 : null,
  };
}

/**
 * Optimizador voraz: elige hasta K celdas inundadas (Nivel 2 o 3) cuyo drenaje a Nivel 1
 * reconecta más población estimada con los centros de salud.
 */
export function optimizePumps(input: PumpOptimizationInput): Result<PumpOptimizationResult, EngineError> {
  const invalid = validate(input);
  if (invalid) return err(invalid);

  const net = getRoutingNet(input.graph);
  const profile = input.profile ?? 'ambulance';

  // Población por índice de nodo (se ignoran nodos fuera del grafo).
  const population = new Float64Array(net.nodeIds.length);
  for (const p of input.populationNodes) {
    const idx = net.indexById.get(p.nodeId);
    if (idx !== undefined) population[idx] += p.population;
  }
  const populated: number[] = [];
  for (let i = 0; i < population.length; i++) if (population[i] > 0) populated.push(i);
  const totalPopulation = populated.reduce((s, i) => s + population[i], 0);

  const healthSources = uniqueIndexes(net, input.healthCenterNodeIds);

  // Aristas por celda: solo las celdas con aristas pueden cambiar una ruta.
  const edgeCountByCell = new Map<CellId, number>();
  for (const ne of net.edges) {
    const cellId = ne.edge.cellId;
    if (cellId !== undefined) edgeCountByCell.set(cellId, (edgeCountByCell.get(cellId) ?? 0) + 1);
  }

  const levels = new Map<CellId, FloodLevel>(input.cellLevels);
  const evaluate = (overrides: ReadonlyMap<CellId, FloodLevel>): Evaluation => {
    const cost = makeEdgeCost(profile, (edge) => edgeLevel(edge, overrides), input.blockedEdgeIds);
    const { dist } = search(net, healthSources, cost, 'reverse');
    let connected = 0;
    for (const i of populated) if (dist[i] !== Infinity) connected += population[i];
    return { connectedPopulation: connected, levels: overrides, dist };
  };

  const beforeEval = evaluate(new Map(levels));
  let current = beforeEval;
  const placements: PumpRankEntry[] = [];
  let cumulative = 0;

  for (let step = 0; step < input.pumpCount; step++) {
    const candidates = [...levels.entries()]
      .filter(([id, level]) => level >= 2 && edgeCountByCell.has(id))
      .map(([id]) => id)
      .sort();

    let best: { cellId: CellId; evaluation: Evaluation; reconnected: number; savedS: number } | undefined;
    for (const cellId of candidates) {
      const trial = new Map(levels);
      trial.set(cellId, 1);
      const evaluation = evaluate(trial);
      const reconnected = evaluation.connectedPopulation - current.connectedPopulation;
      const savedS = timeSaved(populated, population, current.dist, evaluation.dist);
      if (reconnected <= 0 && savedS <= TIME_EPSILON_S) continue;
      if (
        best === undefined ||
        reconnected > best.reconnected ||
        (reconnected === best.reconnected && savedS > best.savedS + TIME_EPSILON_S)
      ) {
        best = { cellId, evaluation, reconnected, savedS };
      }
    }
    if (best === undefined) break;

    const levelBefore = levels.get(best.cellId) ?? 1;
    levels.set(best.cellId, 1);
    cumulative += best.reconnected;
    const affectedEdgeCount = edgeCountByCell.get(best.cellId) ?? 0;
    const savedMin = best.savedS / 60;
    placements.push({
      rank: step + 1,
      cellId: best.cellId,
      levelBefore,
      estimatedReconnectedPopulation: best.reconnected,
      estimatedTimeSavedPersonMin: savedMin,
      cumulativeEstimatedReconnectedPopulation: cumulative,
      affectedEdgeCount,
      justification:
        `Celda ${best.cellId} (Nivel ${levelBefore} estimado): reconecta una población estimada de ` +
        `${fmt(best.reconnected)} personas y ahorra ${fmt(savedMin)} personas-minuto estimadas ` +
        `en ${affectedEdgeCount} tramos viales.`,
    });
    current = best.evaluation;
  }

  const before = summarize(net, input, beforeEval, beforeEval, population, populated);
  const after = summarize(net, input, current, beforeEval, population, populated);
  const reduction =
    before.estimatedAverageTransferMin === null || after.estimatedAverageTransferMin === null
      ? null
      : before.estimatedAverageTransferMin - after.estimatedAverageTransferMin;

  return ok({
    requested: input.pumpCount,
    placements,
    unassigned: input.pumpCount - placements.length,
    estimatedTotalPopulation: totalPopulation,
    before,
    after,
    estimatedAverageTransferReductionMin: reduction,
  });
}
