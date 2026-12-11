import type { CellId, FloodLevel, NodeId, RoadEdge } from '../types/domain';
import type { Grid } from './data/buildGrid';
import type { RoadGraph } from './graph/types';

/** Perfil de movilidad para el ruteo táctico. */
export type MobilityProfile = 'ambulance' | 'rescue_vehicle' | 'pedestrian';

/** Multiplicador de tiempo en aristas de Nivel 2 (anegamiento moderado estimado). */
export const LEVEL_2_PENALTY: Readonly<Record<MobilityProfile, number>> = {
  ambulance: 1.4,
  rescue_vehicle: 1.8,
  pedestrian: 2.5,
};

/** Velocidad vehicular por defecto cuando la arista no trae `baseSpeedKmh`. */
export const DEFAULT_SPEED_KMH = 30;
/** Velocidad de marcha a pie. */
export const PEDESTRIAN_SPEED_KMH = 5;

/** Nivel operativo estimado por celda. Una celda ausente se trata como Nivel 1. */
export type CellLevels = ReadonlyMap<CellId, FloodLevel>;

/** Extrae el nivel de cada celda de una grilla simulada. */
export function cellLevelsFromGrid(grid: Grid): Map<CellId, FloodLevel> {
  const levels = new Map<CellId, FloodLevel>();
  for (const cell of grid.cells) levels.set(cell.id, cell.level);
  return levels;
}

/** Nivel de una arista: el de su celda vinculada; Nivel 1 si no tiene celda. */
export function edgeLevel(edge: RoadEdge, levels: CellLevels): FloodLevel {
  if (edge.cellId === undefined) return 1;
  return levels.get(edge.cellId) ?? 1;
}

/** Tiempo base en segundos de una arista sin inundación. */
export function baseEdgeSeconds(edge: RoadEdge, profile: MobilityProfile): number {
  const kmh =
    profile === 'pedestrian'
      ? PEDESTRIAN_SPEED_KMH
      : edge.baseSpeedKmh !== undefined && edge.baseSpeedKmh > 0
        ? edge.baseSpeedKmh
        : DEFAULT_SPEED_KMH;
  return edge.lengthM / (kmh / 3.6);
}

/** Arista de la red indexada. */
export interface NetEdge {
  /** Posición en `RoutingNet.edges`. */
  readonly index: number;
  readonly edge: RoadEdge;
  readonly from: number;
  readonly to: number;
}

/** Grafo con nodos y aristas indexados por posición, para búsquedas rápidas. */
export interface RoutingNet {
  readonly nodeIds: readonly NodeId[];
  readonly indexById: ReadonlyMap<NodeId, number>;
  readonly edges: readonly NetEdge[];
  readonly outgoing: readonly (readonly NetEdge[])[];
  readonly incoming: readonly (readonly NetEdge[])[];
}

const netCache = new WeakMap<RoadGraph, RoutingNet>();

/** Construye (o recupera de caché) la red indexada. La caché solo mejora el rendimiento. */
export function getRoutingNet(graph: RoadGraph): RoutingNet {
  const cached = netCache.get(graph);
  if (cached) return cached;

  const nodeIds = graph.nodes.map((n) => n.id);
  const indexById = new Map<NodeId, number>();
  nodeIds.forEach((id, i) => indexById.set(id, i));

  const edges: NetEdge[] = [];
  const outgoing: NetEdge[][] = nodeIds.map(() => []);
  const incoming: NetEdge[][] = nodeIds.map(() => []);
  for (const edge of graph.edges) {
    const from = indexById.get(edge.from);
    const to = indexById.get(edge.to);
    if (from === undefined || to === undefined) continue;
    const netEdge: NetEdge = { index: edges.length, edge, from, to };
    edges.push(netEdge);
    outgoing[from].push(netEdge);
    incoming[to].push(netEdge);
  }

  const net: RoutingNet = { nodeIds, indexById, edges, outgoing, incoming };
  netCache.set(graph, net);
  return net;
}

/** Costo en segundos de recorrer una arista; `Infinity` significa bloqueada. */
export type EdgeCost = (edge: NetEdge) => number;

/** Costo de arista según niveles de celda, bloqueos externos y perfil. */
export function makeEdgeCost(
  profile: MobilityProfile,
  levelOf: (edge: RoadEdge) => FloodLevel,
  blockedEdgeIds: ReadonlySet<string>,
): EdgeCost {
  const penalty = LEVEL_2_PENALTY[profile];
  return ({ edge }) => {
    if (blockedEdgeIds.has(edge.id)) return Infinity;
    const level = levelOf(edge);
    if (level === 3) return Infinity;
    const seconds = baseEdgeSeconds(edge, profile);
    return level === 2 ? seconds * penalty : seconds;
  };
}

/** Costo sin inundación ni bloqueos (referencia para medir el retraso). */
export function makeBaseEdgeCost(profile: MobilityProfile): EdgeCost {
  return ({ edge }) => baseEdgeSeconds(edge, profile);
}

/** Resultado de una búsqueda: distancia en segundos y arista previa por nodo. */
export interface SearchTree {
  readonly dist: Float64Array;
  /** Índice en `RoutingNet.edges` de la arista usada para llegar al nodo; -1 si no hay. */
  readonly via: Int32Array;
}

/** Heap binario mínimo con orden total (costo, nodo) para resultados deterministas. */
class MinHeap {
  private costs: number[] = [];
  private nodes: number[] = [];

  get size(): number {
    return this.costs.length;
  }

  private less(i: number, j: number): boolean {
    return this.costs[i] < this.costs[j] || (this.costs[i] === this.costs[j] && this.nodes[i] < this.nodes[j]);
  }

  private swap(i: number, j: number): void {
    [this.costs[i], this.costs[j]] = [this.costs[j], this.costs[i]];
    [this.nodes[i], this.nodes[j]] = [this.nodes[j], this.nodes[i]];
  }

  push(cost: number, node: number): void {
    this.costs.push(cost);
    this.nodes.push(node);
    let i = this.costs.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  /** Extrae el menor. Debe llamarse solo con `size > 0`. */
  pop(): { cost: number; node: number } {
    const top = { cost: this.costs[0], node: this.nodes[0] };
    const lastCost = this.costs.pop() as number;
    const lastNode = this.nodes.pop() as number;
    if (this.costs.length > 0) {
      this.costs[0] = lastCost;
      this.nodes[0] = lastNode;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.costs.length && this.less(l, m)) m = l;
        if (r < this.costs.length && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

/**
 * Dijkstra multi-fuente. `forward` recorre aristas salientes (distancia desde las fuentes);
 * `reverse` recorre las entrantes (distancia desde cada nodo hacia las fuentes).
 * Con `stopAt` termina al fijar ese nodo.
 */
export function search(
  net: RoutingNet,
  sources: readonly number[],
  cost: EdgeCost,
  direction: 'forward' | 'reverse',
  stopAt?: number,
): SearchTree {
  const n = net.nodeIds.length;
  const dist = new Float64Array(n).fill(Infinity);
  const via = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const heap = new MinHeap();
  for (const s of sources) {
    if (dist[s] !== 0) {
      dist[s] = 0;
      heap.push(0, s);
    }
  }
  const adjacency = direction === 'forward' ? net.outgoing : net.incoming;
  while (heap.size > 0) {
    const { cost: d, node: u } = heap.pop();
    if (done[u] === 1) continue;
    done[u] = 1;
    if (u === stopAt) break;
    for (const ne of adjacency[u]) {
      const v = direction === 'forward' ? ne.to : ne.from;
      if (done[v] === 1) continue;
      const c = cost(ne);
      if (c === Infinity) continue;
      const nd = d + c;
      if (nd < dist[v]) {
        dist[v] = nd;
        via[v] = ne.index;
        heap.push(nd, v);
      }
    }
  }
  return { dist, via };
}
