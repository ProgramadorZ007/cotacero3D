import type { LngLat } from '../types/domain';

const EARTH_RADIUS_M = 6_371_008.8;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Distancia haversine en metros entre dos coordenadas WGS84 [lng, lat]. */
export function haversineM(a: LngLat, b: LngLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Longitud en metros de una polilínea (suma de distancias haversine entre vértices consecutivos). */
export function polylineLengthM(points: readonly LngLat[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineM(points[i - 1], points[i]);
  }
  return total;
}

/** Indica si la coordenada es finita y está en lng ∈ [-180, 180], lat ∈ [-90, 90]. */
export function isValidWgs84(p: LngLat): boolean {
  const [lng, lat] = p;
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Punto situado a `distanceM` metros del inicio de la polilínea, interpolando
 * linealmente dentro del segmento correspondiente. Se acota a [0, longitud].
 * Devuelve undefined si la polilínea está vacía.
 */
export function pointAlongPolyline(points: readonly LngLat[], distanceM: number): LngLat | undefined {
  if (points.length === 0) return undefined;
  if (points.length === 1 || distanceM <= 0) return points[0];
  let remaining = distanceM;
  for (let i = 1; i < points.length; i++) {
    const seg = haversineM(points[i - 1], points[i]);
    if (remaining <= seg && seg > 0) {
      const t = remaining / seg;
      const a = points[i - 1];
      const b = points[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    remaining -= seg;
  }
  return points[points.length - 1];
}
