// API pública del motor (M0 + M1). TypeScript puro: sin React, DOM ni red.

// Tipos comunes
export type { Result } from './result';
export { ok, err } from './result';
export type { EngineError, RejectedSegment } from './errors';
export type {
  CellId,
  EdgeId,
  FloodLevel,
  GridCell,
  LngLat,
  NodeId,
  RoadEdge,
  RoadNode,
} from '../types/domain';

// Geometría
export { haversineM, polylineLengthM, isValidWgs84, pointAlongPolyline } from './geo';

// Grafo vial
export type { RoadGraph, RoadSegmentInput } from './graph/types';
export { buildRoadGraph } from './graph/buildRoadGraph';
export type { GraphIndex } from './graph/query';
export { indexGraph, getNode, getEdge, outgoingEdges, nearestNode } from './graph/query';

// Overpass
export type { Bbox, Building, HealthFacility, ParsedOsm } from './data/overpass';
export {
  buildOverpassQuery,
  parseOverpass,
  speedFromTags,
  heightFromTags,
} from './data/overpass';

// Grilla, depresiones y vinculación
export type { Grid } from './data/buildGrid';
export { CELL_SIZE_M, buildGrid, cellIdAt, locateCell } from './data/buildGrid';
export type { DepressionZone } from './data/depressions';
export { applyDepressions } from './data/depressions';
export { edgeMidpoint, linkEdgesToCells } from './data/linkEdges';

// Dataset y clima
export type { DatasetBase } from './data/dataset';
export { DATASET_SCHEMA_VERSION, serializeDataset, loadDataset } from './data/dataset';
export type { WeatherSeries } from './data/weather';
export { weatherUrl, parseWeatherCache } from './data/weather';

// Motor de inundación y niveles
export type { ClimateScenario, FloodedGraph } from './floodEngine';
export { simulateFlood, applyFloodToGraph } from './floodEngine';
export {
  LEVEL_2_THRESHOLD_M,
  LEVEL_3_THRESHOLD_M,
  depthToLevel,
  levelLabel,
  isBlocked,
} from './levels';

// Ruteo táctico (M2) y optimizador de motobombas (M3)
export type { MobilityProfile, CellLevels } from './routingCore';
export { LEVEL_2_PENALTY, cellLevelsFromGrid } from './routingCore';
export type { RouteTargets, SafeRoute, SafeRouteRequest } from './dijkstra';
export { findSafeRoute } from './dijkstra';
export type {
  PopulationNode,
  PumpOptimizationInput,
  PumpOptimizationResult,
  PumpRankEntry,
  PumpStateSummary,
} from './greedyPumps';
export { MAX_PUMPS, optimizePumps } from './greedyPumps';
export type { Demand } from './demand';
export { PERSONS_PER_LEVEL, deriveDemand } from './demand';
