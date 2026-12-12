import { applyFloodToGraph } from "../../engine/index";
import type {
  CellId,
  EdgeId,
  FloodLevel,
  Grid,
  RoadGraph,
} from "../../engine/index";

export interface EdgeLevels {
  /** Nivel de todos los tramos del grafo (Nivel 1 si no tienen celda). */
  levelByEdge: Map<EdgeId, FloodLevel>;
  /** Solo tramos en Nivel 2 o 3 (ausente = Nivel 1). */
  sparse: Map<EdgeId, FloodLevel>;
}

/**
 * Nivel estimado por tramo a partir de niveles de celda dados.
 * Reutiliza `applyFloodToGraph` sobre una copia de la grilla con `level`
 * sobrescrito; las celdas ausentes de `levels` conservan su nivel original.
 */
export function edgeLevelsFor(
  graph: RoadGraph,
  grid: Grid,
  levels: ReadonlyMap<CellId, FloodLevel>,
): EdgeLevels {
  const leveledGrid: Grid = {
    ...grid,
    cells: grid.cells.map((cell) => {
      const level = levels.get(cell.id);
      return level === undefined ? cell : { ...cell, level };
    }),
  };

  const { graph: flooded } = applyFloodToGraph(graph, leveledGrid);
  const levelByEdge = new Map<EdgeId, FloodLevel>();
  const sparse = new Map<EdgeId, FloodLevel>();
  for (const edge of flooded.edges) {
    levelByEdge.set(edge.id, edge.level);
    if (edge.level >= 2) sparse.set(edge.id, edge.level);
  }
  return { levelByEdge, sparse };
}
