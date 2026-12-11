import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { LngLat } from '../src/types/domain';
import {
  parseWeatherCache,
  trimHourlyWindow,
  WEATHER_WINDOW_HOURS,
  weatherUrl,
} from '../src/engine/data/weather';
import type { Bbox } from '../src/engine/data/buildGrid';
import { CHICLAYO_BBOX } from './config/chiclayo.config';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_OUTPUT_PATH = path.resolve(SCRIPT_DIR, '..', 'public', 'data', 'open-meteo-cache.json');
export const WEATHER_TIMEOUT_MS = 30_000;

export interface RunOptions {
  /** Centro del Cuadrante_Estudio como [lng, lat]. */
  center: LngLat;
  /** Ruta del archivo de caché a escribir. */
  outputPath?: string;
  /** Implementación de fetch inyectable (por defecto, el global). */
  fetch?: typeof fetch;
  /** Reloj inyectable para `fetchedAt`. */
  now?: () => Date;
  /** Tiempo límite de la petición en ms. */
  timeoutMs?: number;
  /** Destino de mensajes de error. */
  logError?: (message: string) => void;
}

export function bboxCenter(b: Bbox): LngLat {
  return [(b.west + b.east) / 2, (b.south + b.north) / 2];
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Descarga el clima, lo valida y escribe la caché de forma atómica (temporal + rename).
 * Devuelve el código de salida: 0 en éxito, 1 en cualquier fallo (la caché previa no se toca).
 */
export async function run(options: RunOptions): Promise<number> {
  const outputPath = options.outputPath ?? DEFAULT_OUTPUT_PATH;
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const logError = options.logError ?? ((m: string) => console.error(m));
  const tmpPath = `${outputPath}.tmp`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? WEATHER_TIMEOUT_MS);
  try {
    const res = await doFetch(weatherUrl(options.center), { signal: controller.signal });
    if (!res.ok) {
      logError(`Open-Meteo respondió con HTTP ${res.status}. Se conserva la caché previa.`);
      return 1;
    }
    const fetchedAt = now().toISOString();
    const response = trimHourlyWindow((await res.json()) as unknown, fetchedAt);
    const cache = { fetchedAt, response };

    const parsed = parseWeatherCache(cache);
    if (!parsed.ok) {
      const err = parsed.error;
      logError(
        `Respuesta de Open-Meteo inválida (${err.kind}${'reason' in err ? `: ${err.reason}` : ''}). Se conserva la caché previa.`,
      );
      return 1;
    }

    if (parsed.value.times.length !== WEATHER_WINDOW_HOURS) {
      logError(
        `La serie horaria tiene ${parsed.value.times.length} horas y se requieren ${WEATHER_WINDOW_HOURS}. Se conserva la caché previa.`,
      );
      return 1;
    }
    await mkdir(path.dirname(outputPath), { recursive: true });
    try {
      await writeFile(tmpPath, JSON.stringify(cache, null, 2) + '\n', 'utf8');
      await rename(tmpPath, outputPath);
    } catch (e) {
      await rm(tmpPath, { force: true }).catch(() => undefined);
      throw e;
    }
    return 0;
  } catch (e) {
    logError(`No se pudo actualizar la caché de clima: ${errorMessage(e)}. Se conserva la caché previa.`);
    return 1;
  } finally {
    clearTimeout(timer);
  }
}

function main(): Promise<number> {
  return run({ center: bboxCenter(CHICLAYO_BBOX) });
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      console.error(errorMessage(e));
      process.exitCode = 1;
    },
  );
}
