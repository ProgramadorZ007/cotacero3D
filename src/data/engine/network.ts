import type { EdgeId } from "../../types/domain";
import type { RoadNetwork } from "./types";

/**
 * Proyecta ids de tramos sobre la Red_Vial: conserva solo los existentes en
 * `network.edgeIds`, sin duplicados y en orden ascendente.
 */
export function projectBlockedEdges(
  ids: readonly EdgeId[],
  network: Pick<RoadNetwork, "edgeIds">,
): EdgeId[] {
  const result = new Set<EdgeId>();
  for (const id of ids) {
    if (network.edgeIds.has(id)) result.add(id);
  }
  return [...result].sort();
}
