import type { NodeId } from '../types/domain';
import type { DatasetBase } from './data/dataset';
import type { PopulationNode } from './greedyPumps';
import { indexGraph, nearestNode } from './graph/query';

/** Personas estimadas por planta de edificio. Supuesto a calibrar con datos censales. */
export const PERSONS_PER_LEVEL = 4;
/** Altura típica de una planta en metros, para estimar plantas desde `height`. */
const METERS_PER_LEVEL = 3;

export interface Demand {
  healthCenterNodeIds: NodeId[];
  populationNodes: PopulationNode[];
}

/**
 * Asigna cada centro de salud y cada edificio a su nodo vial más cercano.
 * La población de un edificio es una estimación: plantas × PERSONS_PER_LEVEL.
 */
export function deriveDemand(
  dataset: Pick<DatasetBase, 'graph' | 'buildings' | 'healthFacilities'>,
): Demand {
  const index = indexGraph(dataset.graph);

  const healthNodes = new Set<NodeId>();
  for (const facility of dataset.healthFacilities) {
    const node = nearestNode(index, facility.position);
    if (node) healthNodes.add(node.id);
  }

  const populationByNode = new Map<NodeId, number>();
  for (const building of dataset.buildings) {
    const node = nearestNode(index, building.centroid);
    if (!node) continue;
    const levels =
      building.levels ??
      (building.heightM !== undefined ? Math.max(1, Math.round(building.heightM / METERS_PER_LEVEL)) : 1);
    populationByNode.set(node.id, (populationByNode.get(node.id) ?? 0) + levels * PERSONS_PER_LEVEL);
  }

  return {
    healthCenterNodeIds: [...healthNodes].sort(),
    populationNodes: [...populationByNode.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([nodeId, population]) => ({ nodeId, population })),
  };
}
