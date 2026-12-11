import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CHICLAYO_BBOX } from './config/chiclayo.config';
import { run as runChiclayo } from './fetch-chiclayo';
import { run as runWeather } from './fetch-weather';

type FetchFn = typeof fetch;

const PREVIOUS = '{"previo":true,"nota":"contenido previo ñ"}\n';
const FIXED_NOW = (): Date => new Date('2025-03-01T12:00:00.000Z');
const CENTER: [number, number] = [-79.84, -6.765];

const OVERPASS_MINIMAL = {
  elements: [
    {
      type: 'way',
      id: 1,
      tags: { highway: 'residential' },
      geometry: [
        { lat: -6.77, lon: -79.85 },
        { lat: -6.77, lon: -79.84 },
        { lat: -6.77, lon: -79.83 },
      ],
    },
    {
      type: 'way',
      id: 2,
      tags: { highway: 'primary' },
      geometry: [
        { lat: -6.77, lon: -79.84 },
        { lat: -6.76, lon: -79.84 },
      ],
    },
  ],
};

const WEATHER_HOURS = 120;
const WEATHER_RESPONSE = {
  hourly: {
    time: Array.from({ length: WEATHER_HOURS }, (_, i) => {
      const d = new Date(Date.UTC(2025, 1, 27, i));
      return `${d.toISOString().slice(0, 13)}:00`;
    }),
    precipitation: Array.from({ length: WEATHER_HOURS }, (_, i) => (i % 5) * 0.5),
    soil_moisture_0_to_1cm: Array.from({ length: WEATHER_HOURS }, () => 0.3),
  },
};


const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const failures: Record<string, FetchFn> = {
  'fallo de red': () => Promise.reject(new TypeError('network down')),
  'HTTP no OK': () => Promise.resolve(new Response('error', { status: 503 })),
};

let dir: string;
let outputPath: string;
let errors: string[];
const logError = (m: string): void => {
  errors.push(m);
};

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'cotacero-scripts-'));
  outputPath = path.join(dir, 'out', 'salida.json');
  errors = [];
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function seedPrevious(): Promise<void> {
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, PREVIOUS, 'utf8');
}

async function expectPreviousKept(): Promise<void> {
  expect(await readFile(outputPath, 'utf8')).toBe(PREVIOUS);
  expect(await readdir(path.dirname(outputPath))).toEqual(['salida.json']);
}

describe('fetch-chiclayo (integración)', () => {
  const base = {
    bbox: CHICLAYO_BBOX,
    timeoutMs: 5_000,
    now: FIXED_NOW,
    logError,
    overpassFiles: [] as string[],
  };

  it('éxito: escribe el dataset válido y no deja .tmp', async () => {
    const code = await runChiclayo({
      ...base,
      outputPath,
      fetch: () => Promise.resolve(json(OVERPASS_MINIMAL)),
    });
    expect(code).toBe(0);
    const parsed: unknown = JSON.parse(await readFile(outputPath, 'utf8'));
    expect(parsed).toMatchObject({ generatedAt: '2025-03-01T12:00:00.000Z' });
    expect(await readdir(path.dirname(outputPath))).toEqual(['salida.json']);
    expect(errors).toEqual([]);
  });

  it('usa el endpoint principal con User-Agent y cae al respaldo si falla', async () => {
    const calls: { url: string; userAgent: string | undefined }[] = [];
    const fetchImpl: FetchFn = (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({ url: String(input), userAgent: headers.get('User-Agent') ?? undefined });
      return calls.length === 1
        ? Promise.resolve(json({ remark: 'runtime error' }))
        : Promise.resolve(json(OVERPASS_MINIMAL));
    };
    const code = await runChiclayo({ ...base, outputPath, fetch: fetchImpl });
    expect(code).toBe(0);
    expect(calls.map((c) => c.url)).toEqual([
      'https://overpass.kumi.systems/api/interpreter',
      'https://overpass-api.de/api/interpreter',
    ]);
    expect(calls.every((c) => c.userAgent === 'CotaCeroChiclayo/1.0')).toBe(true);
  });

  it('lee y fusiona archivos Overpass de disco (ways con nodes) sin usar la red', async () => {
    const node = (id: number, lat: number, lon: number): object => ({ type: 'node', id, lat, lon });
    const vias = {
      elements: [
        node(1, -6.77, -79.85),
        node(2, -6.77, -79.84),
        node(3, -6.76, -79.84),
        { type: 'way', id: 10, nodes: [1, 2], tags: { highway: 'residential' } },
        { type: 'way', id: 11, nodes: [2, 3], tags: { highway: 'primary' } },
      ],
    };
    const edificios = {
      elements: [
        node(2, -6.77, -79.84),
        node(4, -6.768, -79.848),
        node(5, -6.768, -79.846),
        node(6, -6.766, -79.847),
        { type: 'way', id: 20, nodes: [4, 5, 6, 4], tags: { building: 'yes', 'building:levels': '2' } },
      ],
    };
    const viasFile = path.join(dir, 'overpass-vias.json');
    const edificiosFile = path.join(dir, 'overpass-edificios.json');
    await writeFile(viasFile, JSON.stringify(vias), 'utf8');
    await writeFile(edificiosFile, JSON.stringify(edificios), 'utf8');
    const code = await runChiclayo({
      ...base,
      outputPath,
      overpassFiles: [viasFile, edificiosFile],
      fetch: () => Promise.reject(new Error('no debe usar la red')),
    });
    expect(code).toBe(0);
    const out = JSON.parse(await readFile(outputPath, 'utf8')) as {
      graph: { edges: unknown[] };
      buildings: unknown[];
    };
    expect(out.graph.edges.length).toBe(4);
    expect(out.buildings.length).toBe(1);
  });
  const invalidResponses: Record<string, FetchFn> = {
    ...failures,
    'respuesta no JSON': () => Promise.resolve(new Response('<html>no json</html>', { status: 200 })),
    'respuesta sin tramos válidos': () => Promise.resolve(json({ elements: [] })),
  };

  for (const [name, fetchImpl] of Object.entries(invalidResponses)) {
    it(`${name}: conserva el archivo previo, devuelve 1 y no deja .tmp`, async () => {
      await seedPrevious();
      const code = await runChiclayo({ ...base, outputPath, fetch: fetchImpl });
      expect(code).toBe(1);
      expect(errors.length).toBeGreaterThan(0);
      await expectPreviousKept();
    });
  }
});

describe('fetch-weather (integración)', () => {
  const base = { center: CENTER, timeoutMs: 5_000, now: FIXED_NOW, logError };

  it('éxito: escribe la caché con fetchedAt y no deja .tmp', async () => {
    const code = await runWeather({
      ...base,
      outputPath,
      fetch: () => Promise.resolve(json(WEATHER_RESPONSE)),
    });
    expect(code).toBe(0);
    const parsed: unknown = JSON.parse(await readFile(outputPath, 'utf8'));
    const { fetchedAt, response } = parsed as { fetchedAt: string; response: { hourly: { time: string[]; precipitation: number[]; soil_moisture_0_to_1cm: number[] } } };
    expect(fetchedAt).toBe('2025-03-01T12:00:00.000Z');
    expect(response.hourly.time).toHaveLength(48);
    expect(response.hourly.precipitation).toHaveLength(48);
    expect(response.hourly.soil_moisture_0_to_1cm).toHaveLength(48);
    expect(response.hourly.time[24]).toBe('2025-03-01T12:00');
    expect(await readdir(path.dirname(outputPath))).toEqual(['salida.json']);
    expect(errors).toEqual([]);
  });

  const invalidResponses: Record<string, FetchFn> = {
    ...failures,
    'respuesta inválida': () => Promise.resolve(json({ hourly: { time: ['a'] } })),
  };

  for (const [name, fetchImpl] of Object.entries(invalidResponses)) {
    it(`${name}: conserva el archivo previo, devuelve 1 y no deja .tmp`, async () => {
      await seedPrevious();
      const code = await runWeather({ ...base, outputPath, fetch: fetchImpl });
      expect(code).toBe(1);
      expect(errors.length).toBeGreaterThan(0);
      await expectPreviousKept();
    });
  }
});
