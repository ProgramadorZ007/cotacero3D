/**
 * Datos de ejemplo deterministas para el proveedor simulado.
 * TypeScript puro: sin React, sin MapLibre, sin Math.random ni Date.now().
 * Todas las cifras son estimadas.
 */
import type {
  EdgeId,
  FloodLevel,
  IncidentReport,
  LngLat,
  PumpPlacement,
  RoadEdge,
} from "../../types/domain";
import type { Bulletin } from "./types";

/** Instante base fijo; todas las fechas de los fixtures son relativas a él. */
export const BASE_INSTANT_ISO = "2025-03-15T06:00:00.000Z";

const BASE_MS = Date.parse(BASE_INSTANT_ISO);

/** Devuelve una marca ISO 8601 a `minutes` minutos del instante base. */
export function isoFromBase(minutes: number): string {
  return new Date(BASE_MS + minutes * 60_000).toISOString();
}

/** Centro de referencia (Chiclayo). */
export const CHICLAYO_CENTER: LngLat = [-79.8409, -6.7714];

/** Tramo con vulnerabilidad fija en [0, 1]: mayor valor, antes sube de nivel. */
export interface FixtureEdge extends RoadEdge {
  vulnerability: number;
}

function haversineM(a: LngLat, b: LngLat): number {
  const R = 6_371_000;
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function edge(
  n: number,
  from: number,
  to: number,
  a: LngLat,
  b: LngLat,
  name: string,
  vulnerability: number,
  level: FloodLevel = 1,
): FixtureEdge {
  return {
    id: `e${n}`,
    from: `n${from}`,
    to: `n${to}`,
    lengthM: haversineM(a, b),
    geometry: [a, b],
    level,
    name,
    vulnerability,
  };
}

const P: Record<number, LngLat> = {
  1: [-79.8509, -6.7714],
  2: [-79.8409, -6.7714],
  3: [-79.8309, -6.7714],
  4: [-79.8509, -6.7634],
  5: [-79.8409, -6.7634],
  6: [-79.8309, -6.7634],
  7: [-79.8509, -6.7794],
  8: [-79.8409, -6.7794],
  9: [-79.8309, -6.7794],
};

export const FIXTURE_EDGES: readonly FixtureEdge[] = [
  edge(1, 1, 2, P[1], P[2], "Av. Balta", 0.2),
  edge(2, 2, 3, P[2], P[3], "Av. Bolognesi", 0.35),
  edge(3, 4, 5, P[4], P[5], "Calle San José", 0.5),
  edge(4, 5, 6, P[5], P[6], "Av. Luis Gonzales", 0.65),
  edge(5, 7, 8, P[7], P[8], "Calle Elías Aguirre", 0.8),
  edge(6, 8, 9, P[8], P[9], "Av. Sáenz Peña", 0.9),
  edge(7, 1, 4, P[1], P[4], "Calle Lora y Lora", 0.3),
  edge(8, 2, 5, P[2], P[5], "Calle Manuel María Izaga", 0.45),
  edge(9, 3, 6, P[3], P[6], "Av. Grau", 0.6),
  edge(10, 7, 1, P[7], P[1], "Calle Tacna", 0.75),
  edge(11, 8, 2, P[8], P[2], "Calle Vicente de la Vega", 0.55),
  edge(12, 9, 3, P[9], P[3], "Av. Chiclayo", 0.95),
];

/** Ubicaciones candidatas de motobombas; `benefit` es una estimación fija. */
export interface PumpCandidate extends PumpPlacement {
  benefit: number;
}

function pump(
  n: number,
  nodeN: number,
  radiusM: number,
  reduction: 0 | 1 | 2,
  benefit: number,
  cells: readonly string[],
): PumpCandidate {
  return {
    id: `pump-${n}`,
    nodeId: `n${nodeN}`,
    position: P[nodeN],
    radiusM,
    expectedLevelReduction: reduction,
    coveredCellIds: cells,
    active: true,
    benefit,
  };
}

export const PUMP_CANDIDATES: readonly PumpCandidate[] = [
  pump(1, 9, 300, 2, 95, ["c-3-3", "c-3-4", "c-4-3"]),
  pump(2, 8, 280, 2, 88, ["c-3-2", "c-3-3", "c-4-2"]),
  pump(3, 7, 260, 1, 72, ["c-3-1", "c-4-1"]),
  pump(4, 6, 250, 1, 60, ["c-1-3", "c-2-3"]),
  pump(5, 5, 240, 1, 48, ["c-1-2", "c-2-2"]),
  pump(6, 3, 220, 1, 35, ["c-2-3", "c-2-4"]),
  pump(7, 1, 200, 0, 20, ["c-2-0"]),
];

function incident(
  n: number,
  position: LngLat,
  edgeId: EdgeId,
  level: FloodLevel,
  description: string,
  minutes: number,
  status: IncidentReport["status"],
): IncidentReport {
  return {
    id: `inc-${n}`,
    position,
    nearestEdgeId: edgeId,
    reportedLevel: level,
    description,
    reportedAt: isoFromBase(minutes),
    status,
  };
}

export const INCIDENT_FIXTURES: readonly IncidentReport[] = [
  incident(1, [-79.8359, -6.7794], "e6", 3, "Agua acumulada, no pasan vehículos", 2160, "verificado"),
  incident(2, [-79.8309, -6.7754], "e12", 3, "Calle bloqueada por anegamiento", 2400, "pendiente"),
  incident(3, [-79.8459, -6.7794], "e5", 2, "Anegamiento moderado en la esquina", 780, "pendiente"),
  incident(4, [-79.8409, -6.7674], "e8", 2, "Charcos extensos en la vía", 1200, "resuelto"),
  incident(5, [-79.8359, -6.7634], "e4", 1, "Sin novedad, tránsito fluido", 30, "descartado"),
];

function bulletin(
  n: number,
  level: FloodLevel,
  edgeId: EdgeId,
  roadName: string,
  message: string,
  minutes: number,
): Bulletin {
  return {
    id: `bol-${n}`,
    level,
    roadName,
    edgeId,
    message,
    issuedAt: isoFromBase(minutes),
  };
}

export const BULLETIN_FIXTURES: readonly Bulletin[] = [
  bulletin(1, 3, "e12", "Av. Chiclayo", "Vía bloqueada por anegamiento estimado. Use rutas alternas.", 2700),
  bulletin(2, 3, "e6", "Av. Sáenz Peña", "Tránsito interrumpido, nivel crítico estimado.", 2280),
  bulletin(3, 2, "e5", "Calle Elías Aguirre", "Anegamiento moderado estimado. Circule con precaución.", 900),
  bulletin(4, 2, "e10", "Calle Tacna", "Posible acumulación de agua en las próximas horas.", 1500),
  bulletin(5, 1, "e1", "Av. Balta", "Tránsito normal.", 0),
];
