// Dataset_Mini de pruebas: TypeScript puro y determinista, solo usa la API pública del motor.
import {
  buildGrid,
  buildRoadGraph,
  linkEdgesToCells,
  type Bbox,
  type Building,
  type DatasetBase,
  type EdgeId,
  type Grid,
  type HealthFacility,
  type LngLat,
  type RoadGraph,
  type RoadSegmentInput,
  type WeatherSeries,
} from '../../../engine';

const SIZE = 8;
const WEST = -79.8445;
const SOUTH = -6.7749;
/** ~790 m por lado: con celdas de 100 m produce exactamente 8×8. */
const SPAN_DEG = 0.0071;
const SPEED_KMH = 30;
const WEATHER_HOURS = 48;
const BASE_TIME_MS = Date.UTC(2026, 0, 15, 0, 0, 0);
const MODERATE_RAIN_MM_H = 2;
const SATURATION = 0.5;

export const MINI_BBOX: Bbox = {
  west: WEST,
  south: SOUTH,
  east: WEST + SPAN_DEG,
  north: SOUTH + SPAN_DEG,
};

function elevationAt(row: number, col: number): number {
  // Relieve suave y determinista (metros).
  return 25 - row * 0.2 + ((row * 3 + col * 5) % 4) * 0.05;
}

function buildMiniGrid(): Grid {
  const result = buildGrid(MINI_BBOX);
  if (!result.ok) throw new Error('Dataset_Mini: bbox inválido');
  const grid = result.value;
  if (grid.rows !== SIZE || grid.cols !== SIZE) {
    throw new Error(`Dataset_Mini: se esperaba una grilla ${SIZE}×${SIZE}`);
  }
  return {
    ...grid,
    cells: grid.cells.map((c) => ({ ...c, elevationM: elevationAt(c.row, c.col) })),
  };
}

function buildMiniGraph(grid: Grid): RoadGraph {
  const centerOf = (row: number, col: number): LngLat => grid.cells[row * SIZE + col].center;
  const segments: RoadSegmentInput[] = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (col + 1 < SIZE) {
        segments.push({
          id: `h-${row}-${col}`,
          coordinates: [centerOf(row, col), centerOf(row, col + 1)],
          name: `Calle ${row + 1}`, // mismo nombre para todos los tramos de la fila
          baseSpeedKmh: SPEED_KMH,
        });
      }
      if (row + 1 < SIZE) {
        segments.push({
          id: `v-${row}-${col}`,
          coordinates: [centerOf(row, col), centerOf(row + 1, col)],
          name: `Avenida ${col + 1}`,
          baseSpeedKmh: SPEED_KMH,
        });
      }
    }
  }
  const built = buildRoadGraph(segments);
  if (!built.ok) throw new Error('Dataset_Mini: grafo vial inválido');
  const elevated = built.value.nodes.map((n) => {
    const row = Math.min(SIZE - 1, Math.max(0, Math.floor((n.position[1] - MINI_BBOX.south) / (SPAN_DEG / SIZE))));
    const col = Math.min(SIZE - 1, Math.max(0, Math.floor((n.position[0] - MINI_BBOX.west) / (SPAN_DEG / SIZE))));
    return { ...n, elevationM: elevationAt(row, col) };
  });
  return linkEdgesToCells({ ...built.value, nodes: elevated }, grid).graph;
}

function buildMiniBuildings(grid: Grid): Building[] {
  const half = SPAN_DEG / SIZE / 8;
  const out: Building[] = [];
  for (let i = 0; i < 20; i++) {
    const cell = grid.cells[(i * 3 + 1) % grid.cells.length];
    const [lng, lat] = cell.center;
    out.push({
      id: `b${i}`,
      centroid: [lng, lat],
      footprint: [
        [lng - half, lat - half],
        [lng + half, lat - half],
        [lng + half, lat + half],
        [lng - half, lat + half],
        [lng - half, lat - half],
      ],
      levels: 1 + (i % 3),
    });
  }
  return out;
}

function buildMiniFacilities(grid: Grid): HealthFacility[] {
  const at = (row: number, col: number): LngLat => grid.cells[row * SIZE + col].center;
  return [
    { id: 'h1', name: 'Hospital Norte', position: at(7, 1), kind: 'hospital' },
    { id: 'h2', name: 'Hospital Centro', position: at(4, 4), kind: 'hospital' },
    { id: 'h3', name: 'Hospital Sur', position: at(0, 6), kind: 'hospital' },
    { id: 'c1', name: 'Clínica Este', position: at(2, 7), kind: 'clinic' },
    { id: 'c2', name: 'Clínica Oeste', position: at(5, 0), kind: 'clinic' },
  ];
}

function buildMiniWeather(): WeatherSeries {
  const times: string[] = [];
  const precipitationMm: number[] = [];
  const saturation: number[] = [];
  for (let h = 0; h < WEATHER_HOURS; h++) {
    times.push(new Date(BASE_TIME_MS + h * 3_600_000).toISOString().slice(0, 16));
    precipitationMm.push(MODERATE_RAIN_MM_H);
    saturation.push(SATURATION);
  }
  return { times, precipitationMm, saturation };
}

function buildMiniDataset(): DatasetBase {
  const grid = buildMiniGrid();
  return {
    schemaVersion: 1,
    generatedAt: new Date(BASE_TIME_MS).toISOString(),
    bbox: MINI_BBOX,
    graph: buildMiniGraph(grid),
    grid,
    buildings: buildMiniBuildings(grid),
    healthFacilities: buildMiniFacilities(grid),
  };
}

export const MINI_DATASET: DatasetBase = buildMiniDataset();
export const MINI_WEATHER: WeatherSeries = buildMiniWeather();

/** Lista pequeña de EdgeId válidos del Dataset_Mini para `fc.constantFrom` en fast-check. */
export const MINI_EDGE_IDS: readonly EdgeId[] = MINI_DATASET.graph.edges
  .filter((_, i) => i % 7 === 0)
  .map((e) => e.id);
