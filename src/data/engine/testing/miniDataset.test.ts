import { describe, expect, it } from 'vitest';
import { loadDataset, parseWeatherCache, serializeDataset } from '../../../engine';
import { MINI_DATASET, MINI_EDGE_IDS, MINI_WEATHER } from './miniDataset';

describe('Dataset_Mini', () => {
  it('tiene la forma esperada', () => {
    expect(MINI_DATASET.grid.rows).toBe(8);
    expect(MINI_DATASET.grid.cols).toBe(8);
    expect(MINI_DATASET.buildings).toHaveLength(20);
    expect(MINI_DATASET.healthFacilities.filter((h) => h.kind === 'hospital')).toHaveLength(3);
    expect(MINI_DATASET.healthFacilities.filter((h) => h.kind === 'clinic')).toHaveLength(2);
    expect(MINI_WEATHER.times).toHaveLength(48);
    expect(MINI_DATASET.graph.edges.every((e) => e.cellId !== undefined)).toBe(true);
  });

  it('repite nombres de vía por fila', () => {
    const names = MINI_DATASET.graph.edges.filter((e) => e.name === 'Calle 1');
    expect(names.length).toBeGreaterThan(1);
  });

  it('pasa loadDataset y la serie pasa parseWeatherCache', () => {
    const loaded = loadDataset(JSON.parse(serializeDataset(MINI_DATASET)));
    expect(loaded.ok).toBe(true);
    const weather = parseWeatherCache({
      response: {
        hourly: {
          time: MINI_WEATHER.times,
          precipitation: MINI_WEATHER.precipitationMm,
          soil_moisture_0_to_1cm: MINI_WEATHER.saturation.map((s) => 0.1 + s * 0.35),
        },
      },
    });
    expect(weather.ok).toBe(true);
  });

  it('MINI_EDGE_IDS contiene ids existentes', () => {
    const ids = new Set(MINI_DATASET.graph.edges.map((e) => e.id));
    expect(MINI_EDGE_IDS.length).toBeGreaterThan(0);
    expect(MINI_EDGE_IDS.every((id) => ids.has(id))).toBe(true);
  });
});
