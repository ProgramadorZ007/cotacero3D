import { describe, expect, it } from 'vitest';
import { applyFloodToGraph, simulateFlood } from './floodEngine';
import { depthToLevel, isBlocked, levelLabel } from './levels';
import type { Grid } from './data/buildGrid';
import type { GridCell, RoadEdge } from '../types/domain';

const cell = (id: string, depressionFactor?: number): GridCell => ({
  id, row: 0, col: 0, center: [0, 0], elevationM: 0, waterDepthM: 0, level: 1, depressionFactor,
});
const grid: Grid = {
  bbox: { west: 0, south: 0, east: 1, north: 1 }, cellSizeM: 100, rows: 1, cols: 2,
  cells: [cell('a'), cell('b', 1)],
};

describe('levels', () => {
  it('clasifica en los umbrales', () => {
    expect(depthToLevel(0.149)).toBe(1);
    expect(depthToLevel(0.15)).toBe(2);
    expect(depthToLevel(0.3)).toBe(3);
    expect(levelLabel(2)).toContain('estimado');
    expect(isBlocked({ level: 3 })).toBe(true);
  });
});

describe('simulateFlood', () => {
  it('calcula profundidad con depresión y no muta', () => {
    const r = simulateFlood(grid, { precipitationMm: [100], saturation: [1], drainageMmH: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.cells[0].waterDepthM).toBeCloseTo(0.1);
    expect(r.value.cells[1].waterDepthM).toBeCloseTo(0.5);
    expect(r.value.cells[1].level).toBe(3);
    expect(grid.cells[1].waterDepthM).toBe(0);
  });
  it('rechaza escenarios inválidos', () => {
    const r = simulateFlood(grid, { precipitationMm: [1], saturation: [2], drainageMmH: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('INVALID_SCENARIO');
  });
});

describe('applyFloodToGraph', () => {
  it('copia nivel y reporta aristas sin cobertura', () => {
    const base = { from: 'n0', to: 'n1', lengthM: 1, geometry: [], level: 1 as const };
    const edges: RoadEdge[] = [
      { ...base, id: 'e0', cellId: 'b' },
      { ...base, id: 'e1' },
      { ...base, id: 'e2', cellId: 'zz' },
    ];
    const flooded = simulateFlood(grid, { precipitationMm: [100], saturation: [1], drainageMmH: 0 });
    if (!flooded.ok) throw new Error('sim');
    const out = applyFloodToGraph({ nodes: [], edges, rejected: [] }, flooded.value);
    expect(out.graph.edges.map((e) => e.level)).toEqual([3, 1, 1]);
    expect(out.uncoveredEdgeIds).toEqual(['e1', 'e2']);
    expect(edges[0].level).toBe(1);
  });
});
