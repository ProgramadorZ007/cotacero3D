import { describe, expect, it } from 'vitest';
import type { RoadEdge } from '../../types/domain';
import { buildGrid, cellIdAt, locateCell } from './buildGrid';
import { applyDepressions } from './depressions';
import { edgeMidpoint, linkEdgesToCells } from './linkEdges';

const bbox = { west: -79.86, south: -6.78, east: -79.84, north: -6.76 };

function mustGrid() {
  const r = buildGrid(bbox);
  if (!r.ok) throw new Error('grid');
  return r.value;
}

describe('buildGrid', () => {
  it('genera ids r{row}c{col} únicos y localiza puntos', () => {
    const g = mustGrid();
    expect(g.cells).toHaveLength(g.rows * g.cols);
    expect(new Set(g.cells.map((c) => c.id)).size).toBe(g.cells.length);
    expect(cellIdAt(2, 3)).toBe('r2c3');
    expect(locateCell(g, [bbox.west, bbox.south])).toBe('r0c0');
    expect(locateCell(g, [bbox.east, bbox.north])).toBe(cellIdAt(g.rows - 1, g.cols - 1));
    expect(locateCell(g, [bbox.east + 1, bbox.north])).toBeUndefined();
  });
  it('rechaza bbox o tamaño inválidos', () => {
    const bad = buildGrid({ ...bbox, west: bbox.east });
    expect(!bad.ok && bad.error.kind).toBe('INVALID_BBOX');
    const size = buildGrid(bbox, 0);
    expect(!size.ok && size.error.kind).toBe('INVALID_BBOX');
  });
});

describe('applyDepressions', () => {
  it('aplica factor decreciente y rechaza zonas inválidas', () => {
    const g = mustGrid();
    const center = g.cells[0].center;
    const r = applyDepressions(g, [{ name: 'z', center, radiusM: 500, maxFactor: 2 }]);
    if (!r.ok) throw new Error('dep');
    expect(r.value.cells[0].depressionFactor).toBeCloseTo(2, 5);
    expect(r.value.cells[r.value.cells.length - 1].depressionFactor).toBe(0);
    const bad = applyDepressions(g, [{ name: 'z', center, radiusM: 0, maxFactor: 1 }]);
    expect(!bad.ok && bad.error.kind).toBe('INVALID_ZONE');
  });
});

describe('linkEdgesToCells', () => {
  it('asigna cellId por punto medio y registra no cubiertas sin mutar', () => {
    const g = mustGrid();
    const mk = (id: string, lng: number): RoadEdge => ({
      id,
      from: 'a',
      to: 'b',
      lengthM: 100,
      geometry: [
        [lng, -6.77],
        [lng + 0.0002, -6.77],
      ],
      level: 1,
    });
    const graph = { nodes: [], edges: [mk('e0', -79.855), mk('e1', 10)], rejected: [] };
    const before = JSON.stringify(graph);
    const { graph: out, uncoveredEdgeIds } = linkEdgesToCells(graph, g);
    expect(JSON.stringify(graph)).toBe(before);
    expect(out.edges[0].cellId).toBe(locateCell(g, edgeMidpoint(graph.edges[0])));
    expect(out.edges[1].cellId).toBeUndefined();
    expect(uncoveredEdgeIds).toEqual(['e1']);
  });
});
