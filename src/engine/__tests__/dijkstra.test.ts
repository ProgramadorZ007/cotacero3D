import { describe, expect, it } from 'vitest';
import { findSafeRoute, type SafeRoute } from '../dijkstra';
import type { MobilityProfile } from '../routingCore';
import { levels, makeGraph } from './fixtures';

/**
 * A --AB (1000 m, celda c1)-- B
 * A --AC (800 m, c2)-- C --CB (800 m, c3)-- B   (desvío de 1600 m)
 * A 36 km/h: AB = 100 s, desvío = 160 s.
 */
const graph = makeGraph([
  { id: 'AB', from: 'A', to: 'B', lengthM: 1000, cellId: 'c1' },
  { id: 'AC', from: 'A', to: 'C', lengthM: 800, cellId: 'c2' },
  { id: 'CB', from: 'C', to: 'B', lengthM: 800, cellId: 'c3' },
]);

function route(
  cellLevels: ReturnType<typeof levels>,
  profile: MobilityProfile = 'ambulance',
  blocked: ReadonlySet<string> = new Set(),
  extra: Partial<Parameters<typeof findSafeRoute>[1]> = {},
): SafeRoute {
  const result = findSafeRoute(graph, {
    origin: 'A',
    destination: 'B',
    cellLevels,
    blockedEdgeIds: blocked,
    profile,
    ...extra,
  });
  if (!result.ok) throw new Error(`error inesperado: ${result.error.kind}`);
  return result.value;
}

describe('findSafeRoute: Nivel 1', () => {
  it('usa la ruta directa y el tiempo base, sin retraso', () => {
    const r = route(levels({}));
    expect(r.found).toBe(true);
    expect(r.edgeIds).toEqual(['AB']);
    expect(r.nodeIds).toEqual(['A', 'B']);
    expect(r.estimatedTimeMin).toBeCloseTo(100 / 60, 9);
    expect(r.baseTimeMin).toBeCloseTo(100 / 60, 9);
    expect(r.delayMin).toBeCloseTo(0, 9);
    expect(r.maxLevel).toBe(1);
    expect(r.distanceM).toBe(1000);
  });
});

describe('findSafeRoute: bloqueo por Nivel 3', () => {
  it('evita la arista en Nivel 3 y toma el desvío', () => {
    const r = route(levels({ c1: 3 }));
    expect(r.edgeIds).toEqual(['AC', 'CB']);
    expect(r.estimatedTimeMin).toBeCloseTo(160 / 60, 9);
    expect(r.delayMin).toBeCloseTo(60 / 60, 9);
  });

  it('devuelve found=false y marca como aislados los destinos si todo camino está en Nivel 3', () => {
    const r = route(levels({ c1: 3, c3: 3 }), 'ambulance', new Set(), {
      targets: { healthCenterNodeIds: ['B', 'Z'], populationNodeIds: ['C', 'B'] },
    });
    expect(r.found).toBe(false);
    expect(r.nodeIds).toEqual([]);
    expect(r.estimatedTimeMin).toBeNull();
    expect(r.delayMin).toBeNull();
    expect(r.baseTimeMin).toBeCloseTo(100 / 60, 9);
    // C sigue alcanzable por AC; B no; Z no existe en el grafo.
    expect(r.isolated.healthCenterNodeIds).toEqual(['B', 'Z']);
    expect(r.isolated.populationNodeIds).toEqual(['B']);
  });

  it('trata un tramo en Nivel 3 como bloqueado también para el perfil a pie', () => {
    const r = route(levels({ c1: 3, c2: 3 }), 'pedestrian');
    expect(r.found).toBe(false);
  });
});

describe('findSafeRoute: desvío por Nivel 2', () => {
  it('la ambulancia (1,4x) mantiene la ruta directa si sigue siendo más rápida', () => {
    const r = route(levels({ c1: 2 }), 'ambulance');
    expect(r.edgeIds).toEqual(['AB']);
    expect(r.estimatedTimeMin).toBeCloseTo((100 * 1.4) / 60, 9);
    expect(r.delayMin).toBeCloseTo((40) / 60, 9);
    expect(r.maxLevel).toBe(2);
  });

  it('el vehículo de rescate (1,8x) se desvía porque 180 s > 160 s', () => {
    const r = route(levels({ c1: 2 }), 'rescue_vehicle');
    expect(r.edgeIds).toEqual(['AC', 'CB']);
    expect(r.estimatedTimeMin).toBeCloseTo(160 / 60, 9);
    expect(r.maxLevel).toBe(1);
  });

  it('a pie usa 5 km/h y penaliza 2,5x en Nivel 2, lo que provoca desvío', () => {
    const r = route(levels({ c1: 2 }), 'pedestrian');
    const walkS = (m: number) => m / (5 / 3.6);
    expect(r.edgeIds).toEqual(['AC', 'CB']);
    expect(r.estimatedTimeMin).toBeCloseTo(walkS(1600) / 60, 9);
    expect(r.baseTimeMin).toBeCloseTo(walkS(1000) / 60, 9);
  });

  it('aplica la penalización por perfil sobre cada tramo en Nivel 2 cuando no hay desvío', () => {
    const only = makeGraph([{ id: 'AB', from: 'A', to: 'B', lengthM: 1000, cellId: 'c1' }]);
    const time = (profile: MobilityProfile) => {
      const res = findSafeRoute(only, {
        origin: 'A',
        destination: 'B',
        cellLevels: levels({ c1: 2 }),
        blockedEdgeIds: new Set(),
        profile,
      });
      if (!res.ok) throw new Error('error inesperado');
      return res.value;
    };
    expect(time('ambulance').estimatedTimeS).toBeCloseTo(100 * 1.4, 9);
    expect(time('rescue_vehicle').estimatedTimeS).toBeCloseTo(100 * 1.8, 9);
    expect(time('pedestrian').estimatedTimeS).toBeCloseTo((1000 / (5 / 3.6)) * 2.5, 9);
  });
});

describe('findSafeRoute: blockedEdgeIds externos', () => {
  it('bloquea una arista en Nivel 1 y fuerza el desvío', () => {
    const r = route(levels({}), 'ambulance', new Set(['AB']));
    expect(r.edgeIds).toEqual(['AC', 'CB']);
    expect(r.delayMin).toBeCloseTo(60 / 60, 9);
  });

  it('bloquea solo el sentido indicado', () => {
    const r = route(levels({}), 'ambulance', new Set(['ABr']));
    expect(r.edgeIds).toEqual(['AB']);
  });

  it('sin ruta alternativa, el bloqueo externo deja el destino aislado', () => {
    const r = route(levels({}), 'ambulance', new Set(['AB', 'CB']), {
      targets: { healthCenterNodeIds: ['B'], populationNodeIds: [] },
    });
    expect(r.found).toBe(false);
    expect(r.isolated.healthCenterNodeIds).toEqual(['B']);
  });

  it('el tiempo base ignora los bloqueos externos', () => {
    const r = route(levels({}), 'ambulance', new Set(['AB']));
    expect(r.baseTimeMin).toBeCloseTo(100 / 60, 9);
  });
});

describe('findSafeRoute: otros casos', () => {
  it('origen igual a destino da ruta vacía con tiempo cero', () => {
    const res = findSafeRoute(graph, {
      origin: 'A',
      destination: 'A',
      cellLevels: levels({}),
      blockedEdgeIds: new Set(),
      profile: 'ambulance',
    });
    expect(res.ok && res.value.found && res.value.estimatedTimeMin === 0).toBe(true);
  });

  it('devuelve UNKNOWN_NODE si el origen o el destino no existen', () => {
    const res = findSafeRoute(graph, {
      origin: 'A',
      destination: 'nope',
      cellLevels: levels({}),
      blockedEdgeIds: new Set(),
      profile: 'ambulance',
    });
    expect(res).toEqual({ ok: false, error: { kind: 'UNKNOWN_NODE', nodeId: 'nope' } });
  });

  it('es determinista y la geometría no repite el vértice de unión', () => {
    const a = route(levels({ c1: 3 }));
    const b = route(levels({ c1: 3 }));
    expect(a).toEqual(b);
    expect(a.geometry).toHaveLength(3);
  });

  it('una arista sin celda vinculada se trata como Nivel 1', () => {
    const g = makeGraph([{ id: 'AB', from: 'A', to: 'B', lengthM: 1000 }]);
    const res = findSafeRoute(g, {
      origin: 'A',
      destination: 'B',
      cellLevels: levels({ c1: 3 }),
      blockedEdgeIds: new Set(),
      profile: 'ambulance',
    });
    expect(res.ok && res.value.found).toBe(true);
  });
});
