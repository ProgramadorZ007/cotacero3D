import type { LngLat } from '../../types/domain';
import type { EngineError } from '../errors';
import { haversineM } from '../geo';
import { err, ok, type Result } from '../result';
import type { Grid } from './buildGrid';

export interface DepressionZone {
  name: string;
  center: LngLat;
  radiusM: number;
  maxFactor: number;
}

function zoneProblem(z: DepressionZone): string | undefined {
  if (!Number.isFinite(z.center[0]) || !Number.isFinite(z.center[1])) {
    return 'El centro debe tener coordenadas finitas';
  }
  if (!Number.isFinite(z.radiusM) || z.radiusM <= 0) return 'El radio debe ser positivo';
  if (!Number.isFinite(z.maxFactor) || z.maxFactor < 0) return 'El factor máximo debe ser >= 0';
  return undefined;
}

/**
 * Asigna a cada celda `depressionFactor` = máximo entre zonas de
 * `maxFactor × (1 − d / radiusM)` para `d < radiusM` (0 si ninguna). Devuelve una grilla nueva.
 */
export function applyDepressions(grid: Grid, zones: readonly DepressionZone[]): Result<Grid, EngineError> {
  for (const zone of zones) {
    const reason = zoneProblem(zone);
    if (reason !== undefined) return err({ kind: 'INVALID_ZONE', zone: zone.name, reason });
  }
  const cells = grid.cells.map((cell) => {
    let factor = 0;
    for (const zone of zones) {
      const d = haversineM(cell.center, zone.center);
      if (d < zone.radiusM) {
        factor = Math.max(factor, zone.maxFactor * (1 - d / zone.radiusM));
      }
    }
    return { ...cell, depressionFactor: factor };
  });
  return ok({ ...grid, cells });
}
