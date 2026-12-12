import { err, loadDataset, ok, parseWeatherCache } from "../../engine/index";
import type {
  DatasetBase,
  EngineError,
  Result,
  WeatherSeries,
} from "../../engine/index";

export type FetchJson = (url: string, signal: AbortSignal) => Promise<unknown>;

export const LOAD_TIMEOUT_MS = 20_000;
export const DATASET_URL = "/data/chiclayo-base.json";
export const WEATHER_URL = "/data/open-meteo-cache.json";

export interface LoadedEngineData {
  dataset: DatasetBase;
  weather: WeatherSeries;
}

/** fetchJson por defecto: exige respuesta HTTP exitosa y devuelve el JSON. */
export const fetchJson: FetchJson = async (url, signal) => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al solicitar ${url}`);
  }
  return (await response.json()) as unknown;
};

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function describeEngineError(error: EngineError): string {
  switch (error.kind) {
    case "INVALID_DATASET":
      return `Datos base inválidos (campo ${error.field}): ${error.reason}`;
    case "INVALID_WEATHER":
      return `Datos de clima inválidos: ${error.reason}`;
    default:
      return `Datos inválidos (${error.kind})`;
  }
}

/** Carga y valida dataset y clima en paralelo. Nunca lanza: los fallos se devuelven como err. */
export async function loadEngineData(
  fetchJsonFn: FetchJson,
  timeoutMs: number = LOAD_TIMEOUT_MS,
): Promise<Result<LoadedEngineData, string>> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        "abort",
        () => reject(new Error("abortado")),
        {
          once: true,
        },
      );
    });
    const [datasetJson, weatherJson] = await Promise.race([
      Promise.all([
        fetchJsonFn(DATASET_URL, controller.signal),
        fetchJsonFn(WEATHER_URL, controller.signal),
      ]),
      aborted,
    ]);

    const dataset = loadDataset(datasetJson);
    if (!dataset.ok) return err(oneLine(describeEngineError(dataset.error)));

    const weather = parseWeatherCache(weatherJson);
    if (!weather.ok) return err(oneLine(describeEngineError(weather.error)));

    return ok({ dataset: dataset.value, weather: weather.value });
  } catch (cause) {
    if (timedOut) {
      return err(
        `Tiempo de espera agotado al cargar los datos (${Math.round(timeoutMs / 1000)} s)`,
      );
    }
    const detail = cause instanceof Error ? cause.message : String(cause);
    return err(oneLine(`No se pudieron cargar los datos: ${detail}`));
  } finally {
    clearTimeout(timer);
  }
}
