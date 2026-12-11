/**
 * Estilo de edificios: altura y color, tanto como funciones TypeScript puras
 * como expresiones de estilo de MapLibre, más un evaluador mínimo para
 * compararlas en pruebas.
 */

/** Color Cyan de hospitales (misma constante que `levels.ts`). */
export const HOSPITAL_COLOR = '#06B6D4';
/** Color de edificio común (misma constante que `levels.ts`). */
export const BUILDING_COLOR = '#1E293B';
/** Altura por defecto, en metros. */
export const DEFAULT_BUILDING_HEIGHT = 9;

/** Devuelve `raw` si es un número finito mayor que 0; en otro caso 9. */
export function normalizeBuildingHeight(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0
    ? raw
    : DEFAULT_BUILDING_HEIGHT;
}

/** Cyan para hospitales; slate oscuro para el resto. */
export function buildingColor(isHospital: boolean): string {
  return isHospital ? HOSPITAL_COLOR : BUILDING_COLOR;
}

/** Expresión de `fill-extrusion-height` para MapLibre. */
export const heightExpr = [
  'case',
  ['all', ['has', 'height'], ['>', ['to-number', ['get', 'height'], 0], 0]],
  ['to-number', ['get', 'height']],
  9,
] as const;

/** Expresión de `fill-extrusion-color` para MapLibre. */
export const colorExpr = [
  'case',
  ['==', ['get', 'isHospital'], true],
  '#06B6D4',
  '#1E293B',
] as const;

export type BuildingStyleProperties = Readonly<Record<string, unknown>>;

/**
 * Emula `to-number` de MapLibre para un valor de propiedad:
 * números se devuelven tal cual, cadenas numéricas se convierten,
 * booleanos dan 0/1 y `null` da 0. Devuelve `undefined` si no es convertible.
 */
function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (value === null) return 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') {
    if (value.trim() === '') return undefined;
    const n = Number(value);
    return Number.isNaN(n) ? undefined : n;
  }
  return undefined;
}

/**
 * Evalúa `heightExpr` sobre las propiedades de un feature.
 *
 * Alineación con `normalizeBuildingHeight`:
 * - number finito > 0 → el valor; number <= 0, NaN, null y undefined (ausente) → 9.
 * - Infinity/-Infinity: MapLibre los devolvería tal cual, pero un GeoJSON (JSON)
 *   no puede contenerlos; el evaluador exige resultado finito para coincidir
 *   con `normalizeBuildingHeight` y devuelve 9.
 * - Diferencia deliberada: una cadena numérica ("12") se convierte a 12 como hace
 *   `to-number` en MapLibre, mientras que `normalizeBuildingHeight` (que solo
 *   acepta `number`) devuelve 9. Las pruebas de equivalencia deben limitarse a
 *   entradas number/null/undefined o excluir cadenas numéricas.
 */
export function evalHeightExpr(properties: BuildingStyleProperties): number {
  if (!('height' in properties) || properties.height === undefined) {
    return DEFAULT_BUILDING_HEIGHT;
  }
  const n = toNumber(properties.height);
  return n !== undefined && Number.isFinite(n) && n > 0
    ? n
    : DEFAULT_BUILDING_HEIGHT;
}

/** Evalúa `colorExpr` sobre las propiedades de un feature. */
export function evalColorExpr(properties: BuildingStyleProperties): string {
  return properties.isHospital === true ? HOSPITAL_COLOR : BUILDING_COLOR;
}
