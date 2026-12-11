import type { Bbox } from '../../src/engine/data/buildGrid';

/**
 * Cuadrante_Estudio de Chiclayo (WGS84). Editable: verifique los límites antes de ejecutar
 * `npm run fetch:data`. Valores aproximados del casco urbano de Chiclayo.
 */
export const CHICLAYO_BBOX: Bbox = {
  west: -79.87,
  south: -6.79,
  east: -79.81,
  north: -6.74,
};

/** Tiempo límite de la consulta a Overpass, en milisegundos. */
export const OVERPASS_TIMEOUT_MS = 60_000;

/** Endpoints públicos de Overpass (sin token), en orden de preferencia: principal y respaldo. */
export const OVERPASS_URLS: readonly string[] = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

/** User-Agent enviado a Overpass. */
export const OVERPASS_USER_AGENT = 'CotaCeroChiclayo/1.0';
