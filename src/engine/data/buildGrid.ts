import type { CellId, GridCell, LngLat } from '../../types/domain';
import type { EngineError } from '../errors';
import { err, ok, type Result } from '../result';

export const CELL_SIZE_M = 100;
const METERS_PER_DEG_LAT = 111_320;

export interface Bbox {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Grid {
  bbox: Bbox;
  cellSizeM: number;
  rows: number;
  cols: number;
  cells: readonly GridCell[];
}

/** Id de celda con el formato `r{row}c{col}`. */
export function cellIdAt(row: number, col: number): CellId {
  return `r${row}c${col}`;
}

/**
 * Construye la grilla regular del bbox. La fila 0 está al sur y la columna 0 al oeste.
 * Las celdas se ordenan por fila y luego por columna y cubren el bbox completo.
 */
export function buildGrid(bbox: Bbox, cellSizeM: number = CELL_SIZE_M): Result<Grid, EngineError> {
  const { west, south, east, north } = bbox;
  if (![west, south, east, north].every(Number.isFinite)) {
    return err({ kind: 'INVALID_BBOX', reason: 'Los límites deben ser números finitos' });
  }
  if (west >= east || south >= north) {
    return err({ kind: 'INVALID_BBOX', reason: 'Se exige west < east y south < north' });
  }
  if (!Number.isFinite(cellSizeM) || cellSizeM <= 0) {
    return err({ kind: 'INVALID_BBOX', reason: 'El tamaño de celda debe ser positivo' });
  }

  const midLatRad = (((south + north) / 2) * Math.PI) / 180;
  const heightM = (north - south) * METERS_PER_DEG_LAT;
  const widthM = (east - west) * METERS_PER_DEG_LAT * Math.cos(midLatRad);
  const rows = Math.max(1, Math.ceil(heightM / cellSizeM));
  const cols = Math.max(1, Math.ceil(widthM / cellSizeM));
  const latStep = (north - south) / rows;
  const lngStep = (east - west) / cols;

  const cells: GridCell[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      cells.push({
        id: cellIdAt(row, col),
        row,
        col,
        center: [west + (col + 0.5) * lngStep, south + (row + 0.5) * latStep],
        elevationM: 0,
        waterDepthM: 0,
        level: 1,
      });
    }
  }
  return ok({ bbox: { west, south, east, north }, cellSizeM, rows, cols, cells });
}

/** Id de la celda que contiene el punto, o undefined si cae fuera del bbox. */
export function locateCell(grid: Grid, p: LngLat): CellId | undefined {
  const { west, south, east, north } = grid.bbox;
  const [lng, lat] = p;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return undefined;
  if (lng < west || lng > east || lat < south || lat > north) return undefined;
  const lngStep = (east - west) / grid.cols;
  const latStep = (north - south) / grid.rows;
  const col = Math.min(grid.cols - 1, Math.floor((lng - west) / lngStep));
  const row = Math.min(grid.rows - 1, Math.floor((lat - south) / latStep));
  return cellIdAt(row, col);
}
