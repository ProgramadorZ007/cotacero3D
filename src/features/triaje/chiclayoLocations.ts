/**
 * Intersecciones conocidas de Chiclayo para el selector rápido de la Vista Ciudadano.
 * Coordenadas [lng, lat] APROXIMADAS para demostración; los IDs de aristas son plausibles
 * pero deben reemplazarse por los del grafo OSM real (M0) cuando exista.
 */
import type { EdgeId, LngLat } from '../../types/domain';

export interface KnownLocation {
  id: string;
  label: string;
  position: LngLat;
  /** Aristas precargadas que se usan como respaldo si no hay grafo cargado. */
  edgeIds: readonly EdgeId[];
}

export const CHICLAYO_KNOWN_LOCATIONS: readonly KnownLocation[] = [
  {
    id: 'elvira-garcia',
    label: 'Av. Elvira García y García',
    position: [-79.8452, -6.7829],
    edgeIds: ['osm-w-2041-a', 'osm-w-2041-b'],
  },
  {
    id: 'bolognesi',
    label: 'Av. Bolognesi con Av. Balta',
    position: [-79.8398, -6.7788],
    edgeIds: ['osm-w-1188-a', 'osm-w-1188-b', 'osm-w-1190'],
  },
  {
    id: 'saenz-pena',
    label: 'Av. Sáenz Peña con Calle Elías Aguirre',
    position: [-79.8371, -6.7726],
    edgeIds: ['osm-w-3307', 'osm-w-3308'],
  },
  {
    id: 'paseo-musas',
    label: 'Paseo Las Musas',
    position: [-79.8472, -6.7655],
    edgeIds: ['osm-w-4412'],
  },
  {
    id: 'hospital-regional',
    label: 'Hospital Regional Lambayeque (Av. Leguía)',
    position: [-79.8636, -6.7569],
    edgeIds: ['osm-w-5120-a', 'osm-w-5120-b'],
  },
];

/** Área aproximada de Chiclayo metropolitano [oeste, sur, este, norte]. */
export const CHICLAYO_BBOX: readonly [number, number, number, number] = [-79.95, -6.86, -79.76, -6.68];

export function isInsideChiclayo(position: LngLat): boolean {
  const [lng, lat] = position;
  const [west, south, east, north] = CHICLAYO_BBOX;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}
