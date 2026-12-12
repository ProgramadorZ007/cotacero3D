// Contexto del Motor: valores derivados que se calculan una sola vez por dataset.
import {
  deriveDemand,
  findSafeRoute,
  indexGraph,
  nearestNode,
  optimizePumps,
  type CellId,
  type CellLevels,
  type DatasetBase,
  type LngLat,
  type NodeId,
  type WeatherSeries,
} from "../../engine/index";
import type { EngineContext, RoadNetwork } from "./types";

/** Base_Operativa: centro del visor. */
export const BASE_OPERATIVA: LngLat = [-79.8409, -6.7714];

const NO_LEVELS: CellLevels = new Map();
const NO_BLOCKS: ReadonlySet<string> = new Set<string>();

function buildNetwork(dataset: DatasetBase): RoadNetwork {
  const edges = dataset.graph.edges;
  return { edges, edgeIds: new Set(edges.map((e) => e.id)), origin: "motor" };
}

export function createEngineContext(
  dataset: DatasetBase,
  weather: WeatherSeries,
  network?: RoadNetwork,
): EngineContext {
  const net = network ?? buildNetwork(dataset);
  const demand = deriveDemand(dataset);
  const index = indexGraph(dataset.graph);

  const base = nearestNode(index, BASE_OPERATIVA);
  if (!base)
    throw new Error(
      "El grafo vial no tiene nodos: no se puede fijar la base operativa.",
    );
  const baseNodeId: NodeId = base.id;

  const withKind = dataset.healthFacilities.filter(
    (f) => f.kind === "hospital",
  );
  const selected = withKind.length > 0 ? withKind : dataset.healthFacilities;
  const hospitals: { facility: (typeof selected)[number]; nodeId: NodeId }[] =
    [];
  for (const facility of selected) {
    const node = nearestNode(index, facility.position);
    if (node) hospitals.push({ facility, nodeId: node.id });
  }

  const pumps = optimizePumps({
    graph: dataset.graph,
    cellLevels: NO_LEVELS,
    blockedEdgeIds: NO_BLOCKS,
    healthCenterNodeIds: demand.healthCenterNodeIds,
    populationNodes: demand.populationNodes,
    pumpCount: 0,
  });
  const connectedPopulation = pumps.ok
    ? pumps.value.before.estimatedConnectedPopulation
    : 0;

  const route = findSafeRoute(dataset.graph, {
    origin: baseNodeId,
    destination: baseNodeId,
    cellLevels: NO_LEVELS,
    blockedEdgeIds: NO_BLOCKS,
    profile: "ambulance",
    targets: {
      healthCenterNodeIds: hospitals.map((h) => h.nodeId),
      populationNodeIds: [],
    },
  });
  let reachableHospitals = 0;
  if (route.ok) {
    const isolated = new Set<NodeId>(route.value.isolated.healthCenterNodeIds);
    reachableHospitals = hospitals.filter(
      (h) => !isolated.has(h.nodeId),
    ).length;
  }

  const cellIds = new Set<CellId>();
  for (const edge of net.edges)
    if (edge.cellId !== undefined) cellIds.add(edge.cellId);
  const routedCellIds = [...cellIds].sort();

  return {
    dataset,
    weather,
    network: net,
    demand,
    baseNodeId,
    hospitals,
    baseline: {
      connectedPopulation,
      reachableHospitals,
      edgeCount: net.edges.length,
    },
    routedCellIds,
  };
}
