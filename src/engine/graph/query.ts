import type { EdgeId, LngLat, NodeId, RoadEdge, RoadNode } from '../../types/domain';
import { haversineM } from '../geo';
import type { RoadGraph } from './types';

/** Índice de consulta sobre un grafo vial. Inmutable desde la perspectiva del llamador. */
export interface GraphIndex {
  readonly nodes: readonly RoadNode[];
  readonly nodeById: ReadonlyMap<NodeId, RoadNode>;
  readonly edgeById: ReadonlyMap<EdgeId, RoadEdge>;
  readonly outgoingByNode: ReadonlyMap<NodeId, readonly RoadEdge[]>;
}

const NO_EDGES: readonly RoadEdge[] = [];

/** Construye los mapas de búsqueda por id y de aristas salientes. O(N + E). */
export function indexGraph(graph: RoadGraph): GraphIndex {
  const nodeById = new Map<NodeId, RoadNode>();
  for (const node of graph.nodes) nodeById.set(node.id, node);

  const edgeById = new Map<EdgeId, RoadEdge>();
  const outgoing = new Map<NodeId, RoadEdge[]>();
  for (const edge of graph.edges) {
    edgeById.set(edge.id, edge);
    const list = outgoing.get(edge.from);
    if (list) list.push(edge);
    else outgoing.set(edge.from, [edge]);
  }

  return { nodes: graph.nodes, nodeById, edgeById, outgoingByNode: outgoing };
}

/** Nodo por id, o undefined si no existe. */
export function getNode(index: GraphIndex, id: NodeId): RoadNode | undefined {
  return index.nodeById.get(id);
}

/** Arista por id, o undefined si no existe. */
export function getEdge(index: GraphIndex, id: EdgeId): RoadEdge | undefined {
  return index.edgeById.get(id);
}

/** Aristas cuyo `from` es el nodo dado; lista vacía si el nodo no existe o no tiene salidas. */
export function outgoingEdges(index: GraphIndex, id: NodeId): readonly RoadEdge[] {
  return index.outgoingByNode.get(id) ?? NO_EDGES;
}

/**
 * Nodo más cercano a `p` por distancia haversine (búsqueda lineal).
 * Desempata por menor id lexicográfico. Devuelve undefined si no hay nodos.
 */
export function nearestNode(index: GraphIndex, p: LngLat): RoadNode | undefined {
  let best: RoadNode | undefined;
  let bestDist = Infinity;
  for (const node of index.nodes) {
    const d = haversineM(p, node.position);
    if (d < bestDist || (d === bestDist && best !== undefined && node.id < best.id)) {
      best = node;
      bestDist = d;
    }
  }
  return best;
}
