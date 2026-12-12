/**
 * Intersecciones conocidas de Chiclayo para el selector rápido de la Vista Ciudadano
 * y los reportes de demostración.
 *
 * Las coordenadas son las de nodos reales del grafo vial de `public/data/chiclayo-base.json`
 * (OSM) y `edgeIds` son las aristas reales a ≤ 25 m de cada nodo, calculadas con la misma
 * distancia punto-segmento de `edgeMatcher.ts`. Se usan como respaldo si el grafo no cargó.
 */
import type { EdgeId, LngLat } from '../../types/domain';

export interface KnownLocation {
  id: string;
  label: string;
  position: LngLat;
  /** Aristas reales a ≤ 25 m; respaldo si no hay grafo cargado. */
  edgeIds: readonly EdgeId[];
}

export const CHICLAYO_KNOWN_LOCATIONS: readonly KnownLocation[] = [
  {
    id: 'elvira-garcia',
    label: 'Av. Elvira García con Calle Las Moras',
    position: [-79.8496188, -6.7742339], // nodo n78
    edgeIds: ['e1278', 'e1279', 'e1335', 'e1336', 'e56', 'e57', 'e734', 'e735'],
  },
  {
    id: 'bolognesi',
    label: 'Av. Francisco Bolognesi con Av. José Balta',
    position: [-79.8387966, -6.7756666], // nodo n249
    edgeIds: [
      'e1059', 'e1060', 'e1350', 'e1352', 'e1364', 'e1365', 'e1501', 'e1502',
      'e1503', 'e1504', 'e1505', 'e1614', 'e204', 'e205', 'e237', 'e238',
    ],
  },
  {
    id: 'saenz-pena',
    label: 'Av. Sáenz Peña con Av. Elías Aguirre',
    position: [-79.8360723, -6.7722097], // nodo n11
    edgeIds: ['e1474', 'e1489', 'e286', 'e4', 'e6', 'e79'],
  },
  {
    id: 'plaza-armas',
    label: 'Plaza de Armas (Av. José Balta con Av. San José)',
    position: [-79.8384576, -6.7713478], // nodo n330
    edgeIds: ['e1488', 'e287', 'e289', 'e290'],
  },
  {
    id: 'hospital-las-mercedes',
    label: 'Acceso Hospital Regional Docente Las Mercedes',
    position: [-79.8435215, -6.7725642], // nodo n1254, a ~53 m del establecimiento
    edgeIds: ['e1378', 'e1379'],
  },
  {
    id: 'bolognesi-santa-victoria',
    label: 'Av. Bolognesi con Av. Santa Victoria',
    position: [-79.8426993, -6.7760365], // nodo n223
    edgeIds: [
      'e1000', 'e1001', 'e1351', 'e1353', 'e1503', 'e1569', 'e1570', 'e1571',
      'e1611', 'e1646', 'e185', 'e203', 'e252', 'e260', 'e261',
    ],
  },
];

/** Área aproximada de Chiclayo metropolitano [oeste, sur, este, norte]. */
export const CHICLAYO_BBOX: readonly [number, number, number, number] = [-79.95, -6.86, -79.76, -6.68];

export function isInsideChiclayo(position: LngLat): boolean {
  const [lng, lat] = position;
  const [west, south, east, north] = CHICLAYO_BBOX;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}
