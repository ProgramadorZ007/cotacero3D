/**
 * Geometría pura para M4. Coordenadas WGS84 en formato [lng, lat].
 */
import type { LngLat } from '../../types/domain';

export const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Distancia Haversine en metros entre dos puntos [lng, lat]. */
export function haversineMeters(a: LngLat, b: LngLat): number {
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Distancia en metros desde un punto al segmento AB.
 * Halla el punto más cercano en un plano equirectangular local centrado en `point`
 * (error despreciable en radios de decenas de metros) y mide con Haversine.
 */
export function pointToSegmentMeters(point: LngLat, a: LngLat, b: LngLat): number {
  const [plng, plat] = point;
  const cosLat = Math.cos(toRad(plat));
  const ax = (a[0] - plng) * cosLat;
  const ay = a[1] - plat;
  const bx = (b[0] - plng) * cosLat;
  const by = b[1] - plat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  const closest: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return haversineMeters(point, closest);
}

/** Distancia mínima en metros desde un punto a una polilínea. Infinity si no tiene vértices. */
export function pointToPolylineMeters(point: LngLat, line: readonly LngLat[]): number {
  if (line.length === 0) return Number.POSITIVE_INFINITY;
  if (line.length === 1) return haversineMeters(point, line[0]);
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < line.length - 1; i += 1) {
    const d = pointToSegmentMeters(point, line[i], line[i + 1]);
    if (d < min) min = d;
  }
  return min;
}
