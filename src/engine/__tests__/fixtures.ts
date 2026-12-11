import type { CellId, EdgeId, FloodLevel, NodeId, RoadEdge, RoadNode } from '../../types/domain';
import type { RoadGraph } from '../graph/types';

/** Velocidad de pruebas: 36 km/h = 10 m/s, de modo que 1000 m = 100 s. */
export const TEST_SPEED_KMH = 36;

export interface EdgeSpec {
  id: EdgeId;
  from: NodeId;
  to: NodeId;
  lengthM: number;
  cellId?: CellId;
}

/**
 * Grafo de prueba con aristas bidireccionales: por cada spec crea la arista `id`
 * y su inversa `id + "r"`, ambas vinculadas a la misma celda.
 */
export function makeGraph(specs: readonly EdgeSpec[]): RoadGraph {
  const nodeIds = new Set<NodeId>();
  const edges: RoadEdge[] = [];
  specs.forEach((spec, i) => {
    nodeIds.add(spec.from);
    nodeIds.add(spec.to);
    const base = { lengthM: spec.lengthM, level: 1 as FloodLevel, baseSpeedKmh: TEST_SPEED_KMH };
    const cell = spec.cellId === undefined ? {} : { cellId: spec.cellId };
    // Coordenadas sintéticas distintas por tramo; la geometría solo se usa para concatenar.
    const a: [number, number] = [-79.84 + i * 0.001, -6.77];
    const b: [number, number] = [-79.84 + i * 0.001, -6.771];
    edges.push({ id: spec.id, from: spec.from, to: spec.to, geometry: [a, b], ...base, ...cell });
    edges.push({ id: `${spec.id}r`, from: spec.to, to: spec.from, geometry: [b, a], ...base, ...cell });
  });
  const nodes: RoadNode[] = [...nodeIds].sort().map((id, i) => ({
    id,
    position: [-79.84 + i * 0.0005, -6.77],
    elevationM: 0,
  }));
  return { nodes, edges, rejected: [] };
}

export function levels(entries: Record<CellId, FloodLevel>): Map<CellId, FloodLevel> {
  return new Map(Object.entries(entries));
}
