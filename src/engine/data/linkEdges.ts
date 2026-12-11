import type { EdgeId, LngLat, RoadEdge } from '../../types/domain';
import { pointAlongPolyline } from '../geo';
import type { RoadGraph } from '../graph/types';
import { locateCell, type Grid } from './buildGrid';

/** Punto situado a la mitad de `lengthM` a lo largo de la geometría de la arista. */
export function edgeMidpoint(edge: RoadEdge): LngLat {
  return pointAlongPolyline(edge.geometry, edge.lengthM / 2) ?? [Number.NaN, Number.NaN];
}

/** Asigna a cada arista la celda de su punto medio. No muta la entrada. */
export function linkEdgesToCells(
  graph: RoadGraph,
  grid: Grid,
): { graph: RoadGraph; uncoveredEdgeIds: readonly EdgeId[] } {
  const uncoveredEdgeIds: EdgeId[] = [];
  const edges = graph.edges.map((edge) => {
    const { cellId: _previous, ...rest } = edge;
    void _previous;
    const cellId = locateCell(grid, edgeMidpoint(edge));
    if (cellId === undefined) {
      uncoveredEdgeIds.push(edge.id);
      return { ...rest, geometry: [...edge.geometry] };
    }
    return { ...rest, geometry: [...edge.geometry], cellId };
  });
  return { graph: { nodes: graph.nodes, edges, rejected: graph.rejected }, uncoveredEdgeIds };
}
