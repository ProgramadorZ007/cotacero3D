import { describe, expect, it } from 'vitest';
import { parseWeatherCache, trimHourlyWindow, weatherUrl } from './weather';

const cache = (hourly: Record<string, unknown>): unknown => ({ fetchedAt: 'x', response: { hourly } });

describe('weather', () => {
  it('construye la URL de Open-Meteo', () => {
    const url = weatherUrl([-79.84, -6.77]);
    expect(url).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(url).toContain('latitude=-6.77');
    expect(url).toContain('longitude=-79.84');
    expect(url).toContain('hourly=precipitation,soil_moisture_0_to_1cm');
    expect(url).toContain('past_days=2');
    expect(url).toContain('forecast_days=3');
  });

  it('normaliza y acota la saturación', () => {
    const r = parseWeatherCache(
      cache({ time: ['a', 'b', 'c'], precipitation: [0, 1, 2], soil_moisture_0_to_1cm: [0.05, 0.275, 0.6] }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.precipitationMm).toEqual([0, 1, 2]);
      expect(r.value.saturation[0]).toBe(0);
      expect(r.value.saturation[1]).toBeCloseTo(0.5, 10);
      expect(r.value.saturation[2]).toBe(1);
    }
  });

  it.each([
    ['sin serie', { time: ['a'], precipitation: [0] }],
    ['longitudes distintas', { time: ['a', 'b'], precipitation: [0], soil_moisture_0_to_1cm: [0.2] }],
    ['precipitación negativa', { time: ['a'], precipitation: [-1], soil_moisture_0_to_1cm: [0.2] }],
    ['precipitación no numérica', { time: ['a'], precipitation: [null], soil_moisture_0_to_1cm: [0.2] }],
  ])('rechaza: %s', (_n, hourly) => {
    const r = parseWeatherCache(cache(hourly));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('INVALID_WEATHER');
  });

  it('rechaza entradas que no son objeto', () => {
    expect(parseWeatherCache(null).ok).toBe(false);
  });
});

describe('trimHourlyWindow', () => {
  const hourly = (n: number): Record<string, unknown> => ({
    time: Array.from({ length: n }, (_, i) => `2025-03-${String(1 + Math.floor(i / 24)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00`),
    precipitation: Array.from({ length: n }, (_, i) => i),
    soil_moisture_0_to_1cm: Array.from({ length: n }, () => 0.3),
  });
  const timesOf = (r: unknown): string[] => (r as { hourly: { time: string[] } }).hourly.time;

  it('devuelve 48 horas contiguas centradas en la hora actual', () => {
    const r = trimHourlyWindow({ hourly: hourly(120) }, '2025-03-03T12:34:00.000Z');
    const t = timesOf(r);
    expect(t).toHaveLength(48);
    expect(t[0]).toBe('2025-03-02T12:00');
    expect(t[24]).toBe('2025-03-03T12:00');
    expect(parseWeatherCache({ fetchedAt: 'x', response: r }).ok).toBe(true);
  });

  it('desplaza la ventana si la hora actual está en el borde de la serie', () => {
    const t = timesOf(trimHourlyWindow({ hourly: hourly(120) }, '2025-03-01T02:00:00.000Z'));
    expect(t).toHaveLength(48);
    expect(t[0]).toBe('2025-03-01T00:00');
  });

  it('deja intacta una serie con menos de 48 horas', () => {
    const response = { hourly: hourly(10) };
    expect(trimHourlyWindow(response, '2025-03-01T02:00:00.000Z')).toBe(response);
  });
});