import type { FloodLevel, GridCell, LngLat, RoadEdge, RoadNode } from '../../types/domain';
import type { EngineError, RejectedSegment } from '../errors';
import type { RoadGraph } from '../graph/types';
import { err, ok, type Result } from '../result';
import type { Bbox, Grid } from './buildGrid';
import type { Building, HealthFacility } from './overpass';

export const DATASET_SCHEMA_VERSION = 1;

export interface DatasetBase {
  schemaVersion: 1;
  /** Marca de tiempo ISO 8601 entregada por el script; el motor no lee la hora. */
  generatedAt: string;
  bbox: Bbox;
  graph: RoadGraph;
  grid: Grid;
  buildings: Building[];
  healthFacilities: HealthFacility[];
}

type Obj = Record<string, unknown>;
type Check<T> = Result<T, EngineError>;

function fail(field: string, reason: string): { ok: false; error: EngineError } {
  return err({ kind: 'INVALID_DATASET', field, reason });
}

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// ---------------------------------------------------------------------------
// Serialización con orden fijo de claves
// ---------------------------------------------------------------------------

function pos(p: LngLat): [number, number] {
  return [p[0], p[1]];
}

function orderCell(c: GridCell): Obj {
  const o: Obj = {
    id: c.id,
    row: c.row,
    col: c.col,
    center: pos(c.center),
    elevationM: c.elevationM,
    waterDepthM: c.waterDepthM,
    level: c.level,
  };
  if (c.depressionFactor !== undefined) o.depressionFactor = c.depressionFactor;
  return o;
}

function orderNode(n: RoadNode): Obj {
  return { id: n.id, position: pos(n.position), elevationM: n.elevationM };
}

function orderEdge(e: RoadEdge): Obj {
  const o: Obj = {
    id: e.id,
    from: e.from,
    to: e.to,
    lengthM: e.lengthM,
    geometry: e.geometry.map(pos),
    level: e.level,
  };
  if (e.name !== undefined) o.name = e.name;
  if (e.baseSpeedKmh !== undefined) o.baseSpeedKmh = e.baseSpeedKmh;
  if (e.cellId !== undefined) o.cellId = e.cellId;
  return o;
}

function orderBuilding(b: Building): Obj {
  const o: Obj = { id: b.id, centroid: pos(b.centroid), footprint: b.footprint.map(pos) };
  if (b.heightM !== undefined) o.heightM = b.heightM;
  if (b.levels !== undefined) o.levels = b.levels;
  return o;
}

function orderFacility(h: HealthFacility): Obj {
  const o: Obj = { id: h.id };
  if (h.name !== undefined) o.name = h.name;
  o.position = pos(h.position);
  o.kind = h.kind;
  return o;
}

function orderBbox(b: Bbox): Obj {
  return { west: b.west, south: b.south, east: b.east, north: b.north };
}

/** Serializa el dataset a JSON con claves en orden fijo (salida determinista). */
export function serializeDataset(d: DatasetBase): string {
  const ordered = {
    schemaVersion: d.schemaVersion,
    generatedAt: d.generatedAt,
    bbox: orderBbox(d.bbox),
    graph: {
      nodes: d.graph.nodes.map(orderNode),
      edges: d.graph.edges.map(orderEdge),
      rejected: d.graph.rejected.map((r) => ({ id: r.id, reason: r.reason })),
    },
    grid: {
      bbox: orderBbox(d.grid.bbox),
      cellSizeM: d.grid.cellSizeM,
      rows: d.grid.rows,
      cols: d.grid.cols,
      cells: d.grid.cells.map(orderCell),
    },
    buildings: d.buildings.map(orderBuilding),
    healthFacilities: d.healthFacilities.map(orderFacility),
  };
  return JSON.stringify(ordered);
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

function num(v: unknown, field: string): Check<number> {
  return typeof v === 'number' && Number.isFinite(v) ? ok(v) : fail(field, 'Se esperaba un número finito');
}

function str(v: unknown, field: string): Check<string> {
  return typeof v === 'string' ? ok(v) : fail(field, 'Se esperaba una cadena');
}

function optNum(o: Obj, key: string, field: string): Check<number | undefined> {
  if (o[key] === undefined) return ok(undefined);
  return num(o[key], `${field}.${key}`);
}

function optStr(o: Obj, key: string, field: string): Check<string | undefined> {
  if (o[key] === undefined) return ok(undefined);
  return str(o[key], `${field}.${key}`);
}

function obj(v: unknown, field: string): Check<Obj> {
  return isObj(v) ? ok(v) : fail(field, 'Se esperaba un objeto');
}

function arr(v: unknown, field: string): Check<unknown[]> {
  return Array.isArray(v) ? ok(v) : fail(field, 'Se esperaba un arreglo');
}

function lngLat(v: unknown, field: string): Check<LngLat> {
  if (!Array.isArray(v) || v.length !== 2) return fail(field, 'Se esperaba [lng, lat]');
  const lng = num(v[0], `${field}[0]`);
  if (!lng.ok) return lng;
  const lat = num(v[1], `${field}[1]`);
  if (!lat.ok) return lat;
  return ok([lng.value, lat.value] as const);
}

function lngLatList(v: unknown, field: string): Check<LngLat[]> {
  const list = arr(v, field);
  if (!list.ok) return list;
  const out: LngLat[] = [];
  for (let i = 0; i < list.value.length; i++) {
    const p = lngLat(list.value[i], `${field}[${i}]`);
    if (!p.ok) return p;
    out.push(p.value);
  }
  return ok(out);
}

function level(v: unknown, field: string): Check<FloodLevel> {
  return v === 1 || v === 2 || v === 3 ? ok(v) : fail(field, 'Se esperaba el nivel 1, 2 o 3');
}

function parseBbox(v: unknown, field: string): Check<Bbox> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const west = num(o.value.west, `${field}.west`);
  if (!west.ok) return west;
  const south = num(o.value.south, `${field}.south`);
  if (!south.ok) return south;
  const east = num(o.value.east, `${field}.east`);
  if (!east.ok) return east;
  const north = num(o.value.north, `${field}.north`);
  if (!north.ok) return north;
  return ok({ west: west.value, south: south.value, east: east.value, north: north.value });
}

function parseNode(v: unknown, field: string): Check<RoadNode> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const id = str(o.value.id, `${field}.id`);
  if (!id.ok) return id;
  const position = lngLat(o.value.position, `${field}.position`);
  if (!position.ok) return position;
  const elevationM = num(o.value.elevationM, `${field}.elevationM`);
  if (!elevationM.ok) return elevationM;
  return ok({ id: id.value, position: position.value, elevationM: elevationM.value });
}

function parseEdge(v: unknown, field: string): Check<RoadEdge> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const id = str(o.value.id, `${field}.id`);
  if (!id.ok) return id;
  const from = str(o.value.from, `${field}.from`);
  if (!from.ok) return from;
  const to = str(o.value.to, `${field}.to`);
  if (!to.ok) return to;
  const lengthM = num(o.value.lengthM, `${field}.lengthM`);
  if (!lengthM.ok) return lengthM;
  const geometry = lngLatList(o.value.geometry, `${field}.geometry`);
  if (!geometry.ok) return geometry;
  const lvl = level(o.value.level, `${field}.level`);
  if (!lvl.ok) return lvl;
  const name = optStr(o.value, 'name', field);
  if (!name.ok) return name;
  const speed = optNum(o.value, 'baseSpeedKmh', field);
  if (!speed.ok) return speed;
  const cellId = optStr(o.value, 'cellId', field);
  if (!cellId.ok) return cellId;
  const edge: RoadEdge = {
    id: id.value,
    from: from.value,
    to: to.value,
    lengthM: lengthM.value,
    geometry: geometry.value,
    level: lvl.value,
  };
  if (name.value !== undefined) edge.name = name.value;
  if (speed.value !== undefined) edge.baseSpeedKmh = speed.value;
  if (cellId.value !== undefined) edge.cellId = cellId.value;
  return ok(edge);
}

function parseRejected(v: unknown, field: string): Check<RejectedSegment> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const id = str(o.value.id, `${field}.id`);
  if (!id.ok) return id;
  const reason = o.value.reason;
  if (reason !== 'TOO_FEW_VERTICES' && reason !== 'OUT_OF_WGS84_RANGE') {
    return fail(`${field}.reason`, 'Motivo de rechazo desconocido');
  }
  return ok({ id: id.value, reason });
}

function parseCell(v: unknown, field: string): Check<GridCell> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const id = str(o.value.id, `${field}.id`);
  if (!id.ok) return id;
  const row = num(o.value.row, `${field}.row`);
  if (!row.ok) return row;
  const col = num(o.value.col, `${field}.col`);
  if (!col.ok) return col;
  const center = lngLat(o.value.center, `${field}.center`);
  if (!center.ok) return center;
  const elevationM = num(o.value.elevationM, `${field}.elevationM`);
  if (!elevationM.ok) return elevationM;
  const waterDepthM = num(o.value.waterDepthM, `${field}.waterDepthM`);
  if (!waterDepthM.ok) return waterDepthM;
  const lvl = level(o.value.level, `${field}.level`);
  if (!lvl.ok) return lvl;
  const dep = optNum(o.value, 'depressionFactor', field);
  if (!dep.ok) return dep;
  const cell: GridCell = {
    id: id.value,
    row: row.value,
    col: col.value,
    center: center.value,
    elevationM: elevationM.value,
    waterDepthM: waterDepthM.value,
    level: lvl.value,
  };
  if (dep.value !== undefined) cell.depressionFactor = dep.value;
  return ok(cell);
}

function parseBuilding(v: unknown, field: string): Check<Building> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const id = str(o.value.id, `${field}.id`);
  if (!id.ok) return id;
  const centroid = lngLat(o.value.centroid, `${field}.centroid`);
  if (!centroid.ok) return centroid;
  const footprint = lngLatList(o.value.footprint, `${field}.footprint`);
  if (!footprint.ok) return footprint;
  const heightM = optNum(o.value, 'heightM', field);
  if (!heightM.ok) return heightM;
  const levels = optNum(o.value, 'levels', field);
  if (!levels.ok) return levels;
  const b: Building = { id: id.value, centroid: centroid.value, footprint: footprint.value };
  if (heightM.value !== undefined) b.heightM = heightM.value;
  if (levels.value !== undefined) b.levels = levels.value;
  return ok(b);
}

function parseFacility(v: unknown, field: string): Check<HealthFacility> {
  const o = obj(v, field);
  if (!o.ok) return o;
  const id = str(o.value.id, `${field}.id`);
  if (!id.ok) return id;
  const name = optStr(o.value, 'name', field);
  if (!name.ok) return name;
  const position = lngLat(o.value.position, `${field}.position`);
  if (!position.ok) return position;
  const kind = str(o.value.kind, `${field}.kind`);
  if (!kind.ok) return kind;
  const h: HealthFacility = { id: id.value, position: position.value, kind: kind.value };
  if (name.value !== undefined) h.name = name.value;
  return ok(h);
}

function parseList<T>(
  v: unknown,
  field: string,
  parseItem: (item: unknown, itemField: string) => Check<T>,
): Check<T[]> {
  const list = arr(v, field);
  if (!list.ok) return list;
  const out: T[] = [];
  for (let i = 0; i < list.value.length; i++) {
    const item = parseItem(list.value[i], `${field}[${i}]`);
    if (!item.ok) return item;
    out.push(item.value);
  }
  return ok(out);
}

function parseGraph(v: unknown): Check<RoadGraph> {
  const o = obj(v, 'graph');
  if (!o.ok) return o;
  const nodes = parseList(o.value.nodes, 'graph.nodes', parseNode);
  if (!nodes.ok) return nodes;
  const edges = parseList(o.value.edges, 'graph.edges', parseEdge);
  if (!edges.ok) return edges;
  const rejected = parseList(o.value.rejected, 'graph.rejected', parseRejected);
  if (!rejected.ok) return rejected;
  return ok({ nodes: nodes.value, edges: edges.value, rejected: rejected.value });
}

function parseGrid(v: unknown): Check<Grid> {
  const o = obj(v, 'grid');
  if (!o.ok) return o;
  const bbox = parseBbox(o.value.bbox, 'grid.bbox');
  if (!bbox.ok) return bbox;
  const cellSizeM = num(o.value.cellSizeM, 'grid.cellSizeM');
  if (!cellSizeM.ok) return cellSizeM;
  const rows = num(o.value.rows, 'grid.rows');
  if (!rows.ok) return rows;
  const cols = num(o.value.cols, 'grid.cols');
  if (!cols.ok) return cols;
  const cells = parseList(o.value.cells, 'grid.cells', parseCell);
  if (!cells.ok) return cells;
  return ok({
    bbox: bbox.value,
    cellSizeM: cellSizeM.value,
    rows: rows.value,
    cols: cols.value,
    cells: cells.value,
  });
}

/**
 * Valida y reconstruye un Dataset_Base desde JSON ya parseado.
 * Devuelve INVALID_DATASET con el campo infractor ante tipos, versión o cellId inválidos.
 */
export function loadDataset(json: unknown): Result<DatasetBase, EngineError> {
  const root = obj(json, '$');
  if (!root.ok) return root;
  const r = root.value;

  if (r.schemaVersion !== DATASET_SCHEMA_VERSION) {
    return fail('schemaVersion', `Versión de esquema no soportada; se espera ${DATASET_SCHEMA_VERSION}`);
  }
  const generatedAt = str(r.generatedAt, 'generatedAt');
  if (!generatedAt.ok) return generatedAt;
  const bbox = parseBbox(r.bbox, 'bbox');
  if (!bbox.ok) return bbox;
  const graph = parseGraph(r.graph);
  if (!graph.ok) return graph;
  const grid = parseGrid(r.grid);
  if (!grid.ok) return grid;
  const buildings = parseList(r.buildings, 'buildings', parseBuilding);
  if (!buildings.ok) return buildings;
  const healthFacilities = parseList(r.healthFacilities, 'healthFacilities', parseFacility);
  if (!healthFacilities.ok) return healthFacilities;

  const cellIds = new Set<string>(grid.value.cells.map((c) => c.id));
  for (let i = 0; i < graph.value.edges.length; i++) {
    const cellId = graph.value.edges[i].cellId;
    if (cellId !== undefined && !cellIds.has(cellId)) {
      return fail(`graph.edges[${i}].cellId`, `La celda "${cellId}" no existe en grid.cells`);
    }
  }

  return ok({
    schemaVersion: DATASET_SCHEMA_VERSION,
    generatedAt: generatedAt.value,
    bbox: bbox.value,
    graph: graph.value,
    grid: grid.value,
    buildings: buildings.value,
    healthFacilities: healthFacilities.value,
  });
}
