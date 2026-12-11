import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LngLat } from '../../types/domain';
import { haversineM } from '../geo';
import { buildRoadGraph } from './buildRoadGraph';
import type { RoadSegmentInput } from './types';

const key = (p: LngLat): string => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;

const freeCoord: fc.Arbitrary<LngLat> = fc.tuple(
  fc.double({ min: -79.9, max: -79.8, noNaN: true }),
  fc.double({ min: -6.8, max: -6.7, noNaN: true }),
);

/** Pool pequeÃ±o de coordenadas para forzar extremos compartidos entre segmentos. */
const sharedPool: readonly LngLat[] = [
  [-79.84, -6.77],
  [-79.841, -6.771],
  [-79.85, -6.75],
  [-79.86, -6.76],
];

const coord: fc.Arbitrary<LngLat> = fc.oneof(
  { weight: 1, arbitrary: freeCoord },
  { weight: 2, arbitrary: fc.constantFrom(...sharedPool) },
);

const segmentsArb: fc.Arbitrary<RoadSegmentInput[]> = fc
  .array(
    fc.record({
      coordinates: fc.array(coord, { minLength: 2, maxLength: 5 }),
      oneway: fc.boolean(),
      baseSpeedKmh: fc.integer({ min: 5, max: 90 }),
    }),
    { minLength: 1, maxLength: 15 },
  )
  .map((items) => items.map((it, i) => ({ id: `s${i}`, ...it })));

describe('buildRoadGraph (propiedades)', () => {
  // Feature: 01-grafo-inundacion, Property 3: Un nodo por coordenada extrema distinta
  // **Validates: Requirements 2.1, 2.2**
  it('crea exactamente un nodo por coordenada extrema distinta y los extremos iguales comparten nodo', () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        const result = buildRoadGraph(segments);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const { nodes, edges } = result.value;

        const expectedKeys = new Set<string>();
        for (const s of segments) {
          expectedKeys.add(key(s.coordinates[0]));
          expectedKeys.add(key(s.coordinates[s.coordinates.length - 1]));
        }

        // Un nodo por coordenada extrema distinta.
        expect(nodes.length).toBe(expectedKeys.size);
        expect(new Set(nodes.map((n) => key(n.position)))).toEqual(expectedKeys);
        expect(new Set(nodes.map((n) => n.id)).size).toBe(nodes.length);

        // Extremos con la misma coordenada comparten nodo.
        const nodeIdByKey = new Map(nodes.map((n) => [key(n.position), n.id]));
        const nodeById = new Map(nodes.map((n) => [n.id, n]));
        for (const [i, s] of segments.entries()) {
          const first = nodeIdByKey.get(key(s.coordinates[0]));
          const last = nodeIdByKey.get(key(s.coordinates[s.coordinates.length - 1]));
          const forward = edges.find((e) => e.id === `e${edgeIndex(segments, i)}`);
          expect(forward?.from).toBe(first);
          expect(forward?.to).toBe(last);
        }
        for (const e of edges) {
          expect(nodeById.has(e.from)).toBe(true);
          expect(nodeById.has(e.to)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: 01-grafo-inundacion, Property 4: Longitud, identificadores y velocidad de las aristas
  // **Validates: Requirements 2.3, 2.4, 2.5**
  it('lengthM es la suma haversine de la geometría, los ids son distintos y baseSpeedKmh viene del segmento', () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        const result = buildRoadGraph(segments);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const { edges } = result.value;

        expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);

        const expectedCount = segments.reduce((n, s) => n + (s.oneway === true ? 1 : 2), 0);
        expect(edges.length).toBe(expectedCount);

        for (const [i, s] of segments.entries()) {
          const start = edgeIndex(segments, i);
          const count = s.oneway === true ? 1 : 2;
          for (const e of edges.slice(start, start + count)) {
            let expected = 0;
            for (let k = 1; k < e.geometry.length; k++) {
              expected += haversineM(e.geometry[k - 1], e.geometry[k]);
            }
            expect(Math.abs(e.lengthM - expected)).toBeLessThanOrEqual(1e-6 * Math.max(1, expected));
            expect(e.baseSpeedKmh).toBe(s.baseSpeedKmh);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});

/** Ãndice de la arista directa del segmento i (cada segmento previo aporta 1 o 2 aristas). */
function edgeIndex(segments: readonly RoadSegmentInput[], i: number): number {
  let n = 0;
  for (let k = 0; k < i; k++) n += segments[k].oneway === true ? 1 : 2;
  return n;
}
