/**
 * Proveedor de Datos_Simulados: TypeScript puro y determinista.
 * Sin Date.now(), sin Math.random(), sin React ni MapLibre.
 * Todas las cifras son estimadas; no se expone profundidad en cm.
 */
import type {
  EdgeId,
  FloodLevel,
  LngLat,
  NodeId,
  PumpPlacement,
  RouteResult,
} from "../../types/domain";
import {
  BASE_INSTANT_ISO,
  BULLETIN_FIXTURES,
  FIXTURE_EDGES,
  INCIDENT_FIXTURES,
  PUMP_CANDIDATES,
  type FixtureEdge,
} from "./fixtures";
import type {
  ComparisonIndicator,
  ScenarioId,
  SimulationDataSource,
  SimulationSnapshot,
} from "./types";

const MAX_HOUR = 48;
const MAX_K = 10;
const HOUR_MS = 3_600_000;
const BASE_MS = Date.parse(BASE_INSTANT_ISO);

/** Intensidad mínima del escenario para que un reporte/boletín de ese nivel sea plausible. */
const MIN_INTENSITY_BY_LEVEL: Readonly<Record<FloodLevel, number>> = {
  1: 0,
  2: 0.25,
  3: 0.6,
};

const POPULATION_MAX = 120_000;
const HOSPITALS_MAX = 3;

/** Nodos de origen y destino de la ruta de ambulancia (ejemplo fijo). */
const AMBULANCE_ORIGIN: NodeId = "n7";
const AMBULANCE_DESTINATION: NodeId = "n3";
const AMBULANCE_SPEED_MS = 8.33;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/** Curva de intensidad por escenario, en [0, 1]. */
export function intensity(scenario: ScenarioId, hour: number): number {
  const h = clampInt(hour, 0, MAX_HOUR);
  let value: number;
  switch (scenario) {
    case "tormenta-moderada":
      value = 0.5 * Math.exp(-(((h - 14) / 8) ** 2));
      break;
    case "nino-costero":
      value = 0.1 + 0.9 * (h / MAX_HOUR) ** 0.8;
      break;
    case "pronostico-48h":
      value = 0.8 * Math.exp(-(((h - 30) / 12) ** 2));
      break;
  }
  return Math.min(1, Math.max(0, value));
}

/** Nivel de un tramo según intensidad y vulnerabilidad fija. */
function edgeLevel(edge: FixtureEdge, i: number): FloodLevel {
  const pressure = i * (0.4 + 0.6 * edge.vulnerability);
  let level: FloodLevel = 1;
  if (pressure >= 0.5) level = 3;
  else if (pressure >= 0.25) level = 2;
  return Math.max(level, edge.level) as FloodLevel;
}

interface LeveledEdge {
  edge: FixtureEdge;
  level: FloodLevel;
}

/** Ruta mínima por distancia sobre tramos (no dirigidos); desempate por id. */
function shortestPath(
  edges: readonly LeveledEdge[],
  origin: NodeId,
  destination: NodeId,
): { edges: LeveledEdge[]; nodes: NodeId[] } | null {
  const nodeIds = Array.from(
    new Set(edges.flatMap((e) => [e.edge.from, e.edge.to])),
  ).sort();
  const dist = new Map<NodeId, number>(nodeIds.map((n) => [n, Infinity]));
  const prev = new Map<NodeId, { node: NodeId; via: LeveledEdge }>();
  const done = new Set<NodeId>();
  dist.set(origin, 0);

  for (;;) {
    let current: NodeId | null = null;
    let best = Infinity;
    for (const n of nodeIds) {
      const d = dist.get(n) ?? Infinity;
      if (!done.has(n) && d < best) {
        best = d;
        current = n;
      }
    }
    if (current === null || current === destination) break;
    done.add(current);
    for (const le of edges) {
      const { from, to, lengthM } = le.edge;
      const next = from === current ? to : to === current ? from : null;
      if (next === null || done.has(next)) continue;
      const candidate = best + lengthM;
      if (candidate < (dist.get(next) ?? Infinity)) {
        dist.set(next, candidate);
        prev.set(next, { node: current, via: le });
      }
    }
  }

  if (!Number.isFinite(dist.get(destination) ?? Infinity)) return null;
  const pathEdges: LeveledEdge[] = [];
  const pathNodes: NodeId[] = [destination];
  let cursor = destination;
  while (cursor !== origin) {
    const step = prev.get(cursor);
    if (!step) return null;
    pathEdges.unshift(step.via);
    pathNodes.unshift(step.node);
    cursor = step.node;
  }
  return { edges: pathEdges, nodes: pathNodes };
}

function buildRoute(leveled: readonly LeveledEdge[]): RouteResult {
  const safe = leveled.filter((e) => e.level < 3);
  const safePath = shortestPath(safe, AMBULANCE_ORIGIN, AMBULANCE_DESTINATION);
  const path =
    safePath ?? shortestPath(leveled, AMBULANCE_ORIGIN, AMBULANCE_DESTINATION);

  if (!path) {
    return {
      found: false,
      origin: AMBULANCE_ORIGIN,
      destination: AMBULANCE_DESTINATION,
      nodeIds: [],
      edgeIds: [],
      geometry: [],
      distanceM: 0,
      estimatedTimeS: 0,
      maxLevel: 3,
    };
  }

  const geometry: LngLat[] = [];
  let distanceM = 0;
  let timeS = 0;
  let maxLevel: FloodLevel = 1;
  path.edges.forEach((le, idx) => {
    const forward = le.edge.from === path.nodes[idx];
    const points = forward ? le.edge.geometry : [...le.edge.geometry].reverse();
    points.forEach((p, j) => {
      if (idx > 0 && j === 0) return;
      geometry.push(p);
    });
    distanceM += le.edge.lengthM;
    const factor = le.level === 1 ? 1 : le.level === 2 ? 0.6 : 0.3;
    timeS += le.edge.lengthM / (AMBULANCE_SPEED_MS * factor);
    if (le.level > maxLevel) maxLevel = le.level;
  });

  return {
    found: safePath !== null,
    origin: AMBULANCE_ORIGIN,
    destination: AMBULANCE_DESTINATION,
    nodeIds: path.nodes,
    edgeIds: path.edges.map((e): EdgeId => e.edge.id),
    geometry,
    distanceM,
    estimatedTimeS: Math.round(timeS),
    maxLevel: safePath !== null ? maxLevel : 3,
  };
}

function buildIndicators(
  i: number,
  k: number,
  level3Count: number,
): SimulationSnapshot["indicators"] {
  // Población conectada estimada.
  const popBefore = Math.round(POPULATION_MAX * (1 - 0.6 * i));
  const popGain = Math.round(k * 1_500 * (0.3 + i));
  const population: ComparisonIndicator = {
    id: "poblacion-conectada",
    before: popBefore,
    after: Math.min(POPULATION_MAX, popBefore + popGain),
    max: POPULATION_MAX,
    unit: "personas",
  };

  // Hospitales accesibles estimados.
  const hospBefore = Math.min(
    HOSPITALS_MAX,
    Math.max(0, Math.round(HOSPITALS_MAX * (1 - 0.9 * i))),
  );
  const hospGain = Math.floor((k * (0.3 + i)) / 3);
  const hospitals: ComparisonIndicator = {
    id: "hospitales-accesibles",
    before: hospBefore,
    after: Math.min(HOSPITALS_MAX, hospBefore + hospGain),
    max: HOSPITALS_MAX,
    unit: "hospitales",
  };

  // Vías en Nivel 3 estimadas.
  const reduction = Math.floor(level3Count * k * 0.06);
  const roads: ComparisonIndicator = {
    id: "vias-nivel-3",
    before: level3Count,
    after: Math.max(0, level3Count - reduction),
    max: FIXTURE_EDGES.length,
    unit: "vías",
  };

  return [population, hospitals, roads];
}

export function createSimulatedDataSource(): SimulationDataSource {
  return {
    getSnapshot(
      scenario: ScenarioId,
      hour: number,
      k: number,
    ): SimulationSnapshot {
      const h = clampInt(hour, 0, MAX_HOUR);
      const kk = clampInt(k, 0, MAX_K);
      const i = intensity(scenario, h);
      const instantMs = BASE_MS + h * HOUR_MS;

      const leveled: LeveledEdge[] = FIXTURE_EDGES.map((edge) => ({
        edge,
        level: edgeLevel(edge, i),
      }));
      const level3Count = leveled.filter((e) => e.level === 3).length;

      const incidents = INCIDENT_FIXTURES.filter(
        (x) =>
          Date.parse(x.reportedAt) <= instantMs &&
          i >= MIN_INTENSITY_BY_LEVEL[x.reportedLevel],
      );
      const bulletins = BULLETIN_FIXTURES.filter(
        (x) =>
          Date.parse(x.issuedAt) <= instantMs &&
          i >= MIN_INTENSITY_BY_LEVEL[x.level],
      );

      let maxLevel: FloodLevel = 1;
      const consider = (level: FloodLevel): void => {
        if (level > maxLevel) maxLevel = level;
      };
      leveled.forEach((e) => consider(e.level));
      incidents.forEach((x) => consider(x.reportedLevel));
      bulletins.forEach((x) => consider(x.level));

      const pumps: PumpPlacement[] = [...PUMP_CANDIDATES]
        .sort((a, b) => b.benefit - a.benefit || a.id.localeCompare(b.id))
        .slice(0, kk)
        .map((c): PumpPlacement => ({
          id: c.id,
          nodeId: c.nodeId,
          position: c.position,
          radiusM: c.radiusM,
          expectedLevelReduction: c.expectedLevelReduction,
          coveredCellIds: c.coveredCellIds,
          active: c.active,
        }));

      const edgeLevels = new Map<EdgeId, FloodLevel>();
      for (const e of leveled) {
        if (e.level >= 2) edgeLevels.set(e.edge.id, e.level);
      }

      return {
        maxLevel,
        ambulanceRoute: buildRoute(leveled),
        edgeLevels,
        pumps,
        incidents,
        bulletins,
        indicators: buildIndicators(i, kk, level3Count),
      };
    },
  };
}
