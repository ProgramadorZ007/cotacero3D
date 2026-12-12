import { describe, expect, it } from 'vitest';
import { climateFor, DRAINAGE_MM_H, SERIES_HOURS } from './scenarios';
import { MINI_WEATHER } from './testing/miniDataset';

describe('climateFor', () => {
  it('usa el prefijo de hour+1 horas y normaliza la hora', () => {
    expect(SERIES_HOURS).toBe(49);
    expect(climateFor('tormenta-moderada', 0, MINI_WEATHER).precipitationMm).toHaveLength(1);
    expect(climateFor('tormenta-moderada', 48, MINI_WEATHER).precipitationMm).toHaveLength(49);
    expect(climateFor('tormenta-moderada', 99, MINI_WEATHER).precipitationMm).toHaveLength(49);
    expect(climateFor('tormenta-moderada', -5, MINI_WEATHER).precipitationMm).toHaveLength(1);
    expect(climateFor('tormenta-moderada', Number.NaN, MINI_WEATHER).precipitationMm).toHaveLength(1);
  });

  it('cada serie es prefijo de la siguiente y el drenaje es 1', () => {
    for (const s of ['pronostico-48h', 'tormenta-moderada', 'nino-costero'] as const) {
      const a = climateFor(s, 10, MINI_WEATHER);
      const b = climateFor(s, 11, MINI_WEATHER);
      expect(b.precipitationMm.slice(0, a.precipitationMm.length)).toEqual(a.precipitationMm);
      expect(b.saturation.slice(0, a.saturation.length)).toEqual(a.saturation);
      expect(a.drainageMmH).toBe(DRAINAGE_MM_H);
      expect(a.precipitationMm).toHaveLength(a.saturation.length);
    }
  });

  it('valores de las curvas sintéticas', () => {
    const t = climateFor('tormenta-moderada', 14, MINI_WEATHER);
    expect(t.precipitationMm[14]).toBeCloseTo(12, 10);
    expect(t.saturation[14]).toBe(0.75);
    const n = climateFor('nino-costero', 30, MINI_WEATHER);
    expect(n.precipitationMm[30]).toBeCloseTo(10, 10);
    expect(n.saturation[30]).toBeCloseTo(0.6 + (0.35 * 30) / 48, 10);
  });

  it('pronóstico recorta a la longitud de la serie real', () => {
    const c = climateFor('pronostico-48h', 48, MINI_WEATHER);
    const len = Math.min(49, MINI_WEATHER.precipitationMm.length);
    expect(c.precipitationMm).toEqual(MINI_WEATHER.precipitationMm.slice(0, len));
    expect(c.saturation).toEqual(MINI_WEATHER.saturation.slice(0, len));
  });
});
