import type { LngLat } from '../../types/domain';
import type { EngineError } from '../errors';
import { err, ok, type Result } from '../result';

/** Humedad volumétrica del suelo (m³/m³) que se considera sin saturación. Calibrable para Chiclayo. */
export const SOIL_MOISTURE_DRY = 0.1;
/** Humedad volumétrica del suelo (m³/m³) que se considera saturación total. Calibrable para Chiclayo. */
export const SOIL_MOISTURE_SATURATED = 0.45;

const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const HOURLY_VARIABLES = 'precipitation,soil_moisture_0_to_1cm';
const PAST_DAYS = 2;
const FORECAST_DAYS = 3;

export interface WeatherSeries {
  times: string[];
  precipitationMm: number[];
  /** Saturación estimada del suelo, 0..1. */
  saturation: number[];
}

/** URL de Open-Meteo para el centro del cuadrante. */
export function weatherUrl(center: LngLat): string {
  const [lng, lat] = center;
  return (
    `${OPEN_METEO_FORECAST_URL}?latitude=${lat}&longitude=${lng}` +
    `&hourly=${HOURLY_VARIABLES}&past_days=${PAST_DAYS}&forecast_days=${FORECAST_DAYS}`
  );
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function invalid(reason: string): { ok: false; error: EngineError } {
  return err({ kind: 'INVALID_WEATHER', reason });
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** Convierte humedad del suelo θ en saturación normalizada 0..1. */
export function soilMoistureToSaturation(theta: number): number {
  return clamp01((theta - SOIL_MOISTURE_DRY) / (SOIL_MOISTURE_SATURATED - SOIL_MOISTURE_DRY));
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Valida la caché `{ fetchedAt, response }` y devuelve la serie horaria. */
export function parseWeatherCache(json: unknown): Result<WeatherSeries, EngineError> {
  if (!isRecord(json)) return invalid('la caché no es un objeto');
  const response = json['response'];
  if (!isRecord(response)) return invalid('falta response');
  const hourly = response['hourly'];
  if (!isRecord(hourly)) return invalid('falta hourly');

  const time = hourly['time'];
  const precip = hourly['precipitation'];
  const soil = hourly['soil_moisture_0_to_1cm'];
  if (!Array.isArray(time)) return invalid('falta la serie time');
  if (!Array.isArray(precip)) return invalid('falta la serie precipitation');
  if (!Array.isArray(soil)) return invalid('falta la serie soil_moisture_0_to_1cm');
  if (time.length !== precip.length || time.length !== soil.length) {
    return invalid('las series tienen longitudes distintas');
  }

  const times: string[] = [];
  const precipitationMm: number[] = [];
  const saturation: number[] = [];
  for (let i = 0; i < time.length; i++) {
    const t: unknown = time[i];
    const p: unknown = precip[i];
    const s: unknown = soil[i];
    if (typeof t !== 'string') return invalid(`time[${i}] no es texto`);
    if (!isFiniteNumber(p)) return invalid(`precipitation[${i}] no es numérico`);
    if (p < 0) return invalid(`precipitation[${i}] es negativo`);
    if (!isFiniteNumber(s)) return invalid(`soil_moisture_0_to_1cm[${i}] no es numérico`);
    times.push(t);
    precipitationMm.push(p);
    saturation.push(soilMoistureToSaturation(s));
  }
  return ok({ times, precipitationMm, saturation });
}

/** Horas de la serie que consume la simulación. */
export const WEATHER_WINDOW_HOURS = 48;

/**
 * Recorta `response.hourly` a una ventana contigua de `hours` horas alrededor de `nowIso`
 * (mitad pasada, mitad pronóstico), desplazada si hace falta para no salirse de la serie.
 * Las horas de Open-Meteo vienen en GMT con formato `YYYY-MM-DDTHH:00`.
 * Si la serie no es interpretable o tiene menos de `hours` horas, devuelve la respuesta intacta
 * para que `parseWeatherCache` informe el problema.
 */
export function trimHourlyWindow(response: unknown, nowIso: string, hours = WEATHER_WINDOW_HOURS): unknown {
  if (!isRecord(response) || !isRecord(response['hourly'])) return response;
  const hourly = response['hourly'];
  const time = hourly['time'];
  if (!Array.isArray(time) || time.length < hours) return response;
  const nowHour = `${nowIso.slice(0, 13)}:00`;
  let idx = (time as unknown[]).findIndex((t) => typeof t === 'string' && t >= nowHour);
  if (idx < 0) idx = time.length - 1;
  const start = Math.min(Math.max(idx - hours / 2, 0), time.length - hours);
  const trimmed: Record<string, unknown> = {};
  for (const key of Object.keys(hourly)) {
    const series = hourly[key];
    trimmed[key] = Array.isArray(series) ? (series as unknown[]).slice(start, start + hours) : series;
  }
  return { ...response, hourly: trimmed };
}