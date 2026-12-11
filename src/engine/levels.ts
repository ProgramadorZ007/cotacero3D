import type { FloodLevel, RoadEdge } from '../types/domain';

/** Umbral (m, estimado) desde el cual una celda pasa a Nivel 2. */
export const LEVEL_2_THRESHOLD_M = 0.15;
/** Umbral (m, estimado) desde el cual una celda pasa a Nivel 3. */
export const LEVEL_3_THRESHOLD_M = 0.3;

export function depthToLevel(depthM: number): FloodLevel {
  if (depthM >= LEVEL_3_THRESHOLD_M) return 3;
  if (depthM >= LEVEL_2_THRESHOLD_M) return 2;
  return 1;
}

export function levelLabel(level: FloodLevel): string {
  switch (level) {
    case 1:
      return 'Nivel 1: normal (estimado)';
    case 2:
      return 'Nivel 2: anegamiento moderado (estimado)';
    case 3:
      return 'Nivel 3: crítico, vía bloqueada (estimado)';
  }
}

export function isBlocked(edge: Pick<RoadEdge, 'level'>): boolean {
  return edge.level === 3;
}
