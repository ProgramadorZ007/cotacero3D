import type { ClimateScenario, WeatherSeries } from "../../engine/index";
import type { ScenarioId } from "../simulated/types";

/** Drenaje (mm/h) común a los tres escenarios. */
export const DRAINAGE_MM_H = 1;
/** Horas de la serie: 0..48. */
export const SERIES_HOURS = 49;

interface GaussianCurve {
  /** Precipitación pico (mm/h). */
  peakMm: number;
  /** Hora del pico. */
  peakHour: number;
  /** Ancho de la curva (horas). */
  width: number;
}

/**
 * Constantes calibrables de los escenarios sintéticos.
 *
 * Valores medidos (estimados) con el dataset real de Chiclayo (1666 tramos),
 * K=0, sin bloqueos, hora 48 (ver scenarios.realDataset.test.ts):
 * - tormenta-moderada: Nivel 2 = 217, Nivel 3 = 0 (0 % del total).
 * - nino-costero: Nivel 2 = 286, Nivel 3 = 225 (13,5 % del total).
 * - hora 0: todos los tramos en Nivel 1 (edgeLevels vacío).
 */
export const SCENARIO_CONSTANTS = {
  drainageMmH: DRAINAGE_MM_H,
  tormentaModerada: {
    curve: { peakMm: 12, peakHour: 14, width: 5 } satisfies GaussianCurve,
    saturation: 0.75,
  },
  ninoCostero: {
    curve: { peakMm: 10, peakHour: 30, width: 12 } satisfies GaussianCurve,
    saturationBase: 0.6,
    saturationGain: 0.35,
  },
} as const;

function normalizeHour(hour: number): number {
  if (!Number.isFinite(hour)) return 0;
  return Math.min(SERIES_HOURS - 1, Math.max(0, Math.trunc(hour)));
}

function gaussian(c: GaussianCurve, h: number): number {
  const z = (h - c.peakHour) / c.width;
  return c.peakMm * Math.exp(-(z * z));
}

function range(n: number, f: (h: number) => number): number[] {
  const out: number[] = [];
  for (let h = 0; h < n; h++) out.push(f(h));
  return out;
}

/** Serie climática del escenario con el prefijo de `hour + 1` horas. */
export function climateFor(
  scenario: ScenarioId,
  hour: number,
  weather: WeatherSeries,
): ClimateScenario {
  const n = normalizeHour(hour) + 1;
  const { drainageMmH, tormentaModerada, ninoCostero } = SCENARIO_CONSTANTS;

  switch (scenario) {
    case "pronostico-48h": {
      const len = Math.min(
        n,
        weather.precipitationMm.length,
        weather.saturation.length,
      );
      return {
        precipitationMm: weather.precipitationMm.slice(0, len),
        saturation: weather.saturation.slice(0, len),
        drainageMmH,
      };
    }
    case "tormenta-moderada":
      return {
        precipitationMm: range(n, (h) => gaussian(tormentaModerada.curve, h)),
        saturation: range(n, () => tormentaModerada.saturation),
        drainageMmH,
      };
    case "nino-costero":
      return {
        precipitationMm: range(n, (h) => gaussian(ninoCostero.curve, h)),
        saturation: range(
          n,
          (h) =>
            ninoCostero.saturationBase + (ninoCostero.saturationGain * h) / 48,
        ),
        drainageMmH,
      };
  }
}
