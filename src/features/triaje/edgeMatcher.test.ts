import { describe, expect, it } from 'vitest';
import type { LngLat, RoadEdge } from '../../types/domain';
import { getEdgesWithinRadius, matchEdgesWithinRadius } from './edgeMatcher';
import { haversineMeters, pointToSegmentMeters } from './geo';

const P: LngLat = [-79.8398, -6.7788];
const M_PER_DEG_LAT = 111_195;
const M_PER_DEG_LNG = 111_195 * Math.cos((6.7788 * Math.PI) / 180);

/** Punto desplazado `north` m al norte y `east` m al este de P. */
const offset = (north: number, east: number): LngLat => [P[0] + east / M_PER_DEG_LNG, P[1] + north / M_PER_DEG_LAT];

function edge(id: string, geometry: LngLat[]): RoadEdge {
  return { id, from: `${id}-a`, to: `${id}-b`, lengthM: 0, geometry, level: 1 };
}

/** Tramo este-oeste de 200 m que pasa a `north` m del punto. */
const eastWest = (id: string, north: number) => edge(id, [offset(north, -100), offset(north, 100)]);

describe('haversineMeters', () => {
  it('es 0 para el mismo punto y simétrica', () => {
    const q = offset(30, 40);
    expect(haversineMeters(P, P)).toBe(0);
    expect(haversineMeters(P, q)).toBeCloseTo(haversineMeters(q, P), 9);
  });

  it('un grado de latitud mide ~111.2 km', () => {
    expect(haversineMeters([0, 0], [0, 1])).toBeGreaterThan(111_100);
    expect(haversineMeters([0, 0], [0, 1])).toBeLessThan(111_300);
  });

  it('mide 30-40-50 m en un triángulo pequeño', () => {
    expect(haversineMeters(P, offset(30, 40))).toBeCloseTo(50, 0);
  });
});

describe('pointToSegmentMeters', () => {
  it('usa la proyección sobre el segmento, no solo los vértices', () => {
    const a = offset(5, -100);
    const b = offset(5, 100);
    expect(haversineMeters(P, a)).toBeGreaterThan(99);
    expect(pointToSegmentMeters(P, a, b)).toBeCloseTo(5, 0);
  });
});

describe('getEdgesWithinRadius', () => {
  const edges: RoadEdge[] = [
    eastWest('calzada-norte', 10),
    eastWest('calzada-sur', -12),
    eastWest('cruce-largo', 5),
    eastWest('borde-dentro', 24),
    eastWest('borde-fuera', 26),
    eastWest('lejana', 40),
    edge('vertical', [offset(-80, 18), offset(80, 18)]),
  ];

  it('cierra TODAS las aristas dentro de 25 m (doble calzada y cuadras fragmentadas)', () => {
    const ids = getEdgesWithinRadius(P, edges);
    expect(ids).toHaveLength(5);
    expect(new Set(ids)).toEqual(new Set(['calzada-norte', 'calzada-sur', 'cruce-largo', 'borde-dentro', 'vertical']));
  });

  it('excluye aristas a más de 25 m', () => {
    const ids = getEdgesWithinRadius(P, edges);
    expect(ids).not.toContain('borde-fuera');
    expect(ids).not.toContain('lejana');
  });

  it('ordena por distancia y es determinista', () => {
    const first = matchEdgesWithinRadius(P, edges);
    expect(first.map((m) => m.edgeId)).toEqual(['cruce-largo', 'calzada-norte', 'calzada-sur', 'vertical', 'borde-dentro']);
    expect(matchEdgesWithinRadius(P, [...edges].reverse())).toEqual(first);
  });

  it('respeta un radio personalizado', () => {
    expect(getEdgesWithinRadius(P, edges, 11).sort()).toEqual(['calzada-norte', 'cruce-largo']);
  });

  it('sin grafo devuelve los affectedEdgeIds de respaldo sin duplicados', () => {
    expect(getEdgesWithinRadius(P, undefined, 25, ['a', 'b', 'a'])).toEqual(['a', 'b']);
    expect(getEdgesWithinRadius(P, [], 25, ['x'])).toEqual(['x']);
    expect(getEdgesWithinRadius(P, undefined)).toEqual([]);
  });

  it('acepta aristas de un solo vértice', () => {
    expect(getEdgesWithinRadius(P, [edge('nodo', [offset(3, 3)])])).toEqual(['nodo']);
  });
});
