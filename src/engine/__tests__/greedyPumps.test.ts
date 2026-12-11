import { describe, expect, it } from 'vitest';
import { optimizePumps, type PumpOptimizationInput } from '../greedyPumps';
import { levels, makeGraph } from './fixtures';

/**
 * H (hospital) --h(500 m, celda h, N1)-- J
 * J --a(500 m, celda a, N3)-- P1   población estimada 100
 * J --b(500 m, celda b, N3)-- P2   población estimada 300
 * J --c(500 m, celda c, N2)-- P3   población estimada 50
 */
const graph = makeGraph([
  { id: 'h', from: 'H', to: 'J', lengthM: 500, cellId: 'h' },
  { id: 'a', from: 'J', to: 'P1', lengthM: 500, cellId: 'a' },
  { id: 'b', from: 'J', to: 'P2', lengthM: 500, cellId: 'b' },
  { id: 'c', from: 'J', to: 'P3', lengthM: 500, cellId: 'c' },
]);

function input(overrides: Partial<PumpOptimizationInput> = {}): PumpOptimizationInput {
  return {
    graph,
    cellLevels: levels({ h: 1, a: 3, b: 3, c: 2 }),
    blockedEdgeIds: new Set(),
    healthCenterNodeIds: ['H'],
    populationNodes: [
      { nodeId: 'P1', population: 100 },
      { nodeId: 'P2', population: 300 },
      { nodeId: 'P3', population: 50 },
    ],
    pumpCount: 3,
    ...overrides,
  };
}

function run(i: PumpOptimizationInput) {
  const r = optimizePumps(i);
  if (!r.ok) throw new Error(`error inesperado: ${r.error.kind}`);
  return r.value;
}

describe('optimizePumps: selección voraz', () => {
  it('ordena por población reconectada y usa el ahorro de tiempo cuando no hay reconexión', () => {
    const r = run(input());
    expect(r.placements.map((p) => p.cellId)).toEqual(['b', 'a', 'c']);
    expect(r.placements.map((p) => p.rank)).toEqual([1, 2, 3]);
    expect(r.placements.map((p) => p.estimatedReconnectedPopulation)).toEqual([300, 100, 0]);
    expect(r.placements.map((p) => p.cumulativeEstimatedReconnectedPopulation)).toEqual([300, 400, 400]);
    expect(r.placements.map((p) => p.levelBefore)).toEqual([3, 3, 2]);
    expect(r.placements[2].estimatedTimeSavedPersonMin).toBeGreaterThan(0);
    expect(r.unassigned).toBe(0);
  });

  it('la justificación incluye la palabra "estimada" y no muestra centímetros', () => {
    const r = run(input());
    for (const p of r.placements) {
      expect(p.justification).toMatch(/estimad/);
      expect(p.justification).not.toMatch(/\bcm\b/);
    }
  });

  it('resume Antes vs. Después con población, hospitales y tiempo promedio', () => {
    const r = run(input());
    expect(r.estimatedTotalPopulation).toBe(450);
    expect(r.before.estimatedConnectedPopulation).toBe(50);
    expect(r.after.estimatedConnectedPopulation).toBe(450);
    expect(r.before.estimatedReachableHealthCenters).toBe(1);
    expect(r.after.estimatedReachableHealthCenters).toBe(1);
    // Cohorte Antes = P3: tramo h = 50 s (N1) + tramo c = 50 s x 1,4 (N2); luego 100 s.
    expect(r.before.estimatedAverageTransferMin).toBeCloseTo((50 + 50 * 1.4) / 60, 9);
    expect(r.after.estimatedAverageTransferMin).toBeCloseTo(100 / 60, 9);
    expect(r.estimatedAverageTransferReductionMin).toBeCloseTo((50 * 0.4) / 60, 9);
  });

  it('cuenta hospitales alcanzables antes y después', () => {
    const g = makeGraph([
      { id: 'x', from: 'P', to: 'H1', lengthM: 500, cellId: 'x' },
      { id: 'y', from: 'P', to: 'H2', lengthM: 500, cellId: 'y' },
    ]);
    const r = run({
      graph: g,
      cellLevels: levels({ x: 3, y: 3 }),
      blockedEdgeIds: new Set(),
      healthCenterNodeIds: ['H1', 'H2'],
      populationNodes: [{ nodeId: 'P', population: 10 }],
      pumpCount: 1,
    });
    expect(r.placements.map((p) => p.cellId)).toEqual(['x']); // empate: menor id
    expect(r.before.estimatedReachableHealthCenters).toBe(0);
    expect(r.after.estimatedReachableHealthCenters).toBe(1);
    expect(r.before.estimatedAverageTransferMin).toBeNull();
    expect(r.estimatedAverageTransferReductionMin).toBeNull();
  });
});

describe('optimizePumps: K y entradas', () => {
  it('K = 0 no asigna nada y Antes es igual a Después', () => {
    const r = run(input({ pumpCount: 0 }));
    expect(r.placements).toEqual([]);
    expect(r.unassigned).toBe(0);
    expect(r.after).toEqual(r.before);
    expect(r.estimatedAverageTransferReductionMin).toBe(0);
  });

  it('se detiene y reporta unidades sin asignar cuando no hay más mejora', () => {
    const r = run(input({ pumpCount: 10 }));
    expect(r.placements).toHaveLength(3);
    expect(r.unassigned).toBe(7);
  });

  it.each([-1, 11, 1.5, Number.NaN])('rechaza K = %s con INVALID_INPUT', (k) => {
    const r = optimizePumps(input({ pumpCount: k }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('INVALID_INPUT');
  });

  it('rechaza población negativa', () => {
    const r = optimizePumps(input({ populationNodes: [{ nodeId: 'P1', population: -1 }] }));
    expect(r.ok).toBe(false);
  });

  it('respeta blockedEdgeIds: drenar la celda no desbloquea una arista reportada', () => {
    const r = run(input({ blockedEdgeIds: new Set(['b', 'br']) }));
    expect(r.placements.map((p) => p.cellId)).toEqual(['a', 'c']);
    expect(r.after.estimatedConnectedPopulation).toBe(150);
  });

  it('no coloca motobombas en celdas sin aristas vinculadas', () => {
    const r = run(input({ cellLevels: levels({ h: 1, a: 3, b: 3, c: 2, huerfana: 3 }) }));
    expect(r.placements.map((p) => p.cellId)).not.toContain('huerfana');
  });

  it('es determinista', () => {
    expect(run(input())).toEqual(run(input()));
  });
});

describe('optimizePumps: mejora monotónica con K', () => {
  it('la población conectada no disminuye al aumentar K de 0 a 10', () => {
    const connected = Array.from({ length: 11 }, (_, k) => run(input({ pumpCount: k })).after.estimatedConnectedPopulation);
    for (let k = 1; k < connected.length; k++) {
      expect(connected[k]).toBeGreaterThanOrEqual(connected[k - 1]);
    }
    expect(connected[0]).toBe(50);
    expect(connected[1]).toBe(350);
    expect(connected[2]).toBe(450);
    expect(connected[10]).toBe(450);
  });

  it('las ubicaciones con K son prefijo de las de K + 1 y la reducción de tiempo no baja', () => {
    let previous = run(input({ pumpCount: 0 }));
    for (let k = 1; k <= 10; k++) {
      const current = run(input({ pumpCount: k }));
      expect(current.placements.slice(0, previous.placements.length)).toEqual(previous.placements);
      expect(current.estimatedAverageTransferReductionMin ?? 0).toBeGreaterThanOrEqual(
        previous.estimatedAverageTransferReductionMin ?? 0,
      );
      expect(current.after.estimatedReachableHealthCenters).toBeGreaterThanOrEqual(
        previous.after.estimatedReachableHealthCenters,
      );
      previous = current;
    }
  });
});
