import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildGrid, type Bbox } from '../src/engine/data/buildGrid';
import { serializeDataset, DATASET_SCHEMA_VERSION } from '../src/engine/data/dataset';
import { applyDepressions, type DepressionZone } from '../src/engine/data/depressions';
import { linkEdgesToCells } from '../src/engine/data/linkEdges';
import {
  buildOverpassQuery,
  mergeOverpassResponses,
  parseOverpass,
  type ParsedOsm,
} from '../src/engine/data/overpass';
import type { EngineError } from '../src/engine/errors';
import { buildRoadGraph } from '../src/engine/graph/buildRoadGraph';
import {
  CHICLAYO_BBOX,
  OVERPASS_TIMEOUT_MS,
  OVERPASS_URLS,
  OVERPASS_USER_AGENT,
} from './config/chiclayo.config';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..');

export const DEFAULT_OUTPUT_PATH = path.join(PROJECT_ROOT, 'public', 'data', 'chiclayo-base.json');
export const DEFAULT_DEPRESSIONS_PATH = path.join(SCRIPT_DIR, 'data', 'depresiones-chiclayo.json');

/** Respuestas Overpass guardadas en disco; si todas existen se usan en lugar de la red. */
export const DEFAULT_OVERPASS_FILES: readonly string[] = [
  path.join(PROJECT_ROOT, 'data', 'overpass-vias.json'),
  path.join(PROJECT_ROOT, 'data', 'overpass-edificios.json'),
];

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RunOptions {
  /** `fetch` inyectable (por defecto el global). */
  fetch?: FetchLike;
  /** Ruta de salida de `chiclayo-base.json`. */
  outputPath?: string;
  /** Ruta del JSON con las zonas de depresión. */
  depressionsPath?: string;
  bbox?: Bbox;
  /** Archivos Overpass a leer y fusionar. Lista vacía: consulta la red. Por defecto, data/overpass-*.json. */
  overpassFiles?: readonly string[];
  /** Endpoints de Overpass en orden: el primero es el principal y el resto, respaldo. */
  overpassUrls?: readonly string[];
  timeoutMs?: number;
  /** Reloj inyectable para `generatedAt`. */
  now?: () => Date;
  /** Destino de los mensajes de error (por defecto `console.error`). */
  logError?: (message: string) => void;
}

class ScriptError extends Error {}

function describeEngineError(e: EngineError): string {
  switch (e.kind) {
    case 'EMPTY_GRAPH':
      return `EMPTY_GRAPH: ningún tramo válido (${e.rejected.length} rechazados)`;
    case 'INVALID_ZONE':
      return `INVALID_ZONE (${e.zone}): ${e.reason}`;
    case 'INVALID_DATASET':
      return `INVALID_DATASET (${e.field}): ${e.reason}`;
    case 'UNKNOWN_NODE':
      return `UNKNOWN_NODE: ${e.nodeId}`;
    default:
      return `${e.kind}: ${e.reason}`;
  }
}

function unwrap<T>(r: { ok: true; value: T } | { ok: false; error: EngineError }): T {
  if (!r.ok) throw new ScriptError(describeEngineError(r.error));
  return r.value;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseZones(json: unknown): DepressionZone[] {
  if (!Array.isArray(json)) throw new ScriptError('depresiones: se esperaba un arreglo de zonas');
  return json.map((item: unknown, i: number): DepressionZone => {
    if (!isRecord(item)) throw new ScriptError(`depresiones[${i}]: se esperaba un objeto`);
    const { name, center, radiusM, maxFactor } = item;
    if (
      typeof name !== 'string' ||
      !Array.isArray(center) ||
      center.length !== 2 ||
      typeof center[0] !== 'number' ||
      typeof center[1] !== 'number' ||
      typeof radiusM !== 'number' ||
      typeof maxFactor !== 'number'
    ) {
      throw new ScriptError(`depresiones[${i}]: debe tener name, center [lng, lat], radiusM y maxFactor`);
    }
    return { name, center: [center[0], center[1]], radiusM, maxFactor };
  });
}

async function readZones(file: string): Promise<DepressionZone[]> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    throw new ScriptError(`No se pudo leer ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ScriptError(`${file} no es JSON válido`);
  }
  return parseZones(json);
}

/** Consulta Overpass con tiempo límite; rechaza ante timeout, error HTTP o cuerpo no JSON. */
async function queryOverpass(
  doFetch: FetchLike,
  url: string,
  query: string,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ScriptError(`Overpass no respondió en ${Math.round(timeoutMs / 1000)} s`));
    }, timeoutMs);
  });
  const request = (async (): Promise<unknown> => {
    const response = await doFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': OVERPASS_USER_AGENT,
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!response.ok) throw new ScriptError(`Overpass respondió HTTP ${response.status}`);
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new ScriptError('La respuesta de Overpass no es JSON válido');
    }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    request.catch(() => undefined);
  }
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

/** Lee y fusiona respuestas Overpass guardadas en disco (vías, edificios, centros de salud). */
async function readOsmFromFiles(files: readonly string[]): Promise<ParsedOsm> {
  const responses: unknown[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (e) {
      throw new ScriptError(`No se pudo leer ${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
    try {
      responses.push(JSON.parse(text) as unknown);
    } catch {
      throw new ScriptError(`${file} no es JSON válido`);
    }
  }
  return unwrap(parseOverpass(mergeOverpassResponses(responses)));
}
/** Prueba cada endpoint en orden; pasa al siguiente si falla la consulta o la respuesta no es interpretable. */
async function fetchOsm(
  doFetch: FetchLike,
  urls: readonly string[],
  query: string,
  timeoutMs: number,
): Promise<ParsedOsm> {
  const failures: string[] = [];
  for (const url of urls) {
    try {
      const raw = await queryOverpass(doFetch, url, query, timeoutMs);
      return unwrap(parseOverpass(raw));
    } catch (e) {
      failures.push(`${url}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new ScriptError(`Todos los endpoints de Overpass fallaron (${failures.join(' | ')})`);
}

/**
 * Descarga y construye el Dataset_Base. Devuelve el código de salida (0 éxito, 1 fallo).
 * El archivo de salida solo se reemplaza (renombrado atómico) si todo el proceso tuvo éxito.
 */
export async function run(options: RunOptions = {}): Promise<number> {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const outputPath = options.outputPath ?? DEFAULT_OUTPUT_PATH;
  const bbox = options.bbox ?? CHICLAYO_BBOX;
  const logError = options.logError ?? ((m: string) => console.error(m));
  const tempPath = `${outputPath}.tmp`;

  try {
    const zones = await readZones(options.depressionsPath ?? DEFAULT_DEPRESSIONS_PATH);
    const files = options.overpassFiles ?? DEFAULT_OVERPASS_FILES;
    const useDisk = files.length > 0 && (await Promise.all(files.map(fileExists))).every(Boolean);
    const osm = useDisk
      ? await readOsmFromFiles(files)
      : await fetchOsm(
          doFetch,
          options.overpassUrls ?? OVERPASS_URLS,
          buildOverpassQuery(bbox),
          options.timeoutMs ?? OVERPASS_TIMEOUT_MS,
        );
    const roadGraph = unwrap(buildRoadGraph(osm.segments));
    const baseGrid = unwrap(buildGrid(bbox));
    const grid = unwrap(applyDepressions(baseGrid, zones));
    const { graph, uncoveredEdgeIds } = linkEdgesToCells(roadGraph, grid);
    if (uncoveredEdgeIds.length > 0) {
      console.warn(`Aviso: ${uncoveredEdgeIds.length} aristas fuera de la grilla (sin cellId).`);
    }

    const generatedAt = (options.now ?? (() => new Date()))().toISOString();
    const json = serializeDataset({
      schemaVersion: DATASET_SCHEMA_VERSION,
      generatedAt,
      bbox,
      graph,
      grid,
      buildings: osm.buildings,
      healthFacilities: osm.healthFacilities,
    });

    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(tempPath, json, 'utf8');
    await rename(tempPath, outputPath);
    return 0;
  } catch (e) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    logError(`fetch-chiclayo: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await run();
}
