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

const WEATHER_RESPONSE = {
  hourly: {
    time: ['2025-03-01T00:00', '2025-03-01T01:00'],
    precipitation: [0, 1.5],
    soil_moisture_0_to_1cm: [0.2, 0.3],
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
  const base = { bbox: CHICLAYO_BBOX, timeoutMs: 5_000, now: FIXED_NOW, logError };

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
    expect(parsed).toEqual({ fetchedAt: '2025-03-01T12:00:00.000Z', response: WEATHER_RESPONSE });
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
