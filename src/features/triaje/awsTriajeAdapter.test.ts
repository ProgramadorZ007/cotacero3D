import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CloudTimeoutError,
  createLocalAdapter,
  loadAmplifyOutputs,
  submitReportWithFallback,
  suggestWithFallback,
  withTimeout,
  type TriajeCloudAdapter,
} from './awsTriajeAdapter';
import { createTriajeStore } from './triajeStore';
import type { TriageSuggestion } from './types';

const never = <T>() => new Promise<T>(() => undefined);

const AI: TriageSuggestion = {
  severity: 3,
  urgency: 'ALTA',
  confidence: 0.88,
  justification: 'Calzada cubierta. Nivel 3 estimado.',
  source: 'AI_BEDROCK',
  status: 'SUGERIDO',
  suggestedAt: '2026-02-14T12:00:05.000Z',
};

/** Adaptador "configurado" con métodos sobrescribibles. */
function cloudAdapter(overrides: Partial<TriajeCloudAdapter> = {}): TriajeCloudAdapter {
  return {
    isCloudConfigured: () => Promise.resolve(true),
    uploadPhoto: () => Promise.resolve({ s3Key: 'public/reports/x.jpg' }),
    createRemoteReport: () => Promise.resolve({ remoteId: 'remote-1' }),
    classifyPhotoWithVision: () => Promise.resolve(AI),
    subscribeToReports: () => () => undefined,
    ...overrides,
  };
}

const request = { incidentType: 'aniego_no_registrado' as const, description: 'agua hasta la rodilla' };
const newStore = () => createTriajeStore({ storage: null, seed: () => [] });
const input = { position: [-79.8398, -6.7788] as const, incidentType: 'aniego_no_registrado' as const, description: 'agua hasta la rodilla' };

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('withTimeout', () => {
  it('rechaza con CloudTimeoutError si la promesa no termina', async () => {
    await expect(withTimeout(never<number>(), 10)).rejects.toBeInstanceOf(CloudTimeoutError);
  });

  it('devuelve el valor si termina a tiempo', async () => {
    await expect(withTimeout(Promise.resolve(7), 50)).resolves.toBe(7);
  });
});

describe('suggestWithFallback', () => {
  it('sin AWS configurado usa el clasificador local al instante', async () => {
    const started = Date.now();
    const s = await suggestWithFallback(createLocalAdapter(), request);
    expect(s.source).toBe('FALLBACK_LOCAL');
    expect(s.status).toBe('SUGERIDO');
    expect(s.severity).toBe(3);
    expect(Date.now() - started).toBeLessThan(100);
  });

  it('si Bedrock falla (red, CORS, credenciales) usa el respaldo local', async () => {
    const adapter = cloudAdapter({ classifyPhotoWithVision: () => Promise.reject(new TypeError('Failed to fetch')) });
    expect((await suggestWithFallback(adapter, request)).source).toBe('FALLBACK_LOCAL');
  });

  it('si Bedrock no responde a tiempo usa el respaldo local', async () => {
    const adapter = cloudAdapter({ classifyPhotoWithVision: () => never() });
    const started = Date.now();
    expect((await suggestWithFallback(adapter, request, 20)).source).toBe('FALLBACK_LOCAL');
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('si la detección de configuración falla usa el respaldo local', async () => {
    const adapter = cloudAdapter({ isCloudConfigured: () => Promise.reject(new Error('outputs inválido')) });
    expect((await suggestWithFallback(adapter, request)).source).toBe('FALLBACK_LOCAL');
  });

  it('con AWS disponible devuelve la sugerencia de Bedrock', async () => {
    expect((await suggestWithFallback(cloudAdapter(), request)).source).toBe('AI_BEDROCK');
  });
});

describe('submitReportWithFallback', () => {
  it('modo local: crea el reporte PENDIENTE al instante con sugerencia local', async () => {
    const store = newStore();
    const { report, cloud } = submitReportWithFallback(store, createLocalAdapter(), input);
    expect(store.getReport(report.id)?.triageStatus).toBe('PENDIENTE');
    expect(store.getReport(report.id)?.suggestion?.source).toBe('FALLBACK_LOCAL');
    await expect(cloud).resolves.toEqual({ synced: false, suggestionSource: 'FALLBACK_LOCAL' });
    expect(store.getReport(report.id)?.syncState).toBe('LOCAL');
  });

  it('si falla la creación remota no deja el reporte huérfano', async () => {
    const store = newStore();
    const adapter = cloudAdapter({ createRemoteReport: () => Promise.reject(new Error('401 credenciales vencidas')) });
    const { report, cloud } = submitReportWithFallback(store, adapter, input);
    await expect(cloud).resolves.toEqual({ synced: false, suggestionSource: 'FALLBACK_LOCAL' });
    const saved = store.getReport(report.id);
    expect(saved?.triageStatus).toBe('PENDIENTE');
    expect(saved?.syncState).toBe('ERROR_SYNC');
    expect(saved?.suggestion?.source).toBe('FALLBACK_LOCAL');
  });

  it('si la subida de la foto se cuelga, expira y conserva el reporte local', async () => {
    const store = newStore();
    const adapter = cloudAdapter({ uploadPhoto: () => never() });
    const { report, cloud } = submitReportWithFallback(store, adapter, { ...input, photoBlob: new Blob(['x'], { type: 'image/jpeg' }) }, 20);
    await expect(cloud).resolves.toMatchObject({ synced: false });
    expect(store.getReport(report.id)?.syncState).toBe('ERROR_SYNC');
  });

  it('si la sugerencia de IA tarda, queda sincronizado con la sugerencia local', async () => {
    const store = newStore();
    const adapter = cloudAdapter({ classifyPhotoWithVision: () => never() });
    const { report, cloud } = submitReportWithFallback(store, adapter, input, 20);
    await expect(cloud).resolves.toEqual({ synced: true, suggestionSource: 'FALLBACK_LOCAL' });
    expect(store.getReport(report.id)?.syncState).toBe('SINCRONIZADO');
    expect(store.getReport(report.id)?.suggestion?.source).toBe('FALLBACK_LOCAL');
  });

  it('con la nube disponible aplica la sugerencia de Bedrock sin confirmar', async () => {
    const store = newStore();
    const { report, cloud } = submitReportWithFallback(store, cloudAdapter(), { ...input, photoBlob: new Blob(['x'], { type: 'image/jpeg' }) });
    await expect(cloud).resolves.toEqual({ synced: true, suggestionSource: 'AI_BEDROCK' });
    const saved = store.getReport(report.id);
    expect(saved?.suggestion?.source).toBe('AI_BEDROCK');
    expect(saved?.triageStatus).toBe('PENDIENTE');
    expect(saved?.remoteId).toBe('remote-1');
    expect(saved?.s3Key).toBe('public/reports/x.jpg');
  });
});

describe('loadAmplifyOutputs', () => {
  it('devuelve null si la nube está desactivada por variable de entorno', async () => {
    vi.stubEnv('VITE_COTACERO_CLOUD', 'off');
    await expect(loadAmplifyOutputs()).resolves.toBeNull();
  });

  it('devuelve null si VITE_AMPLIFY_OUTPUTS no es JSON válido', async () => {
    vi.stubEnv('VITE_AMPLIFY_OUTPUTS', '{roto');
    await expect(loadAmplifyOutputs()).resolves.toBeNull();
  });

  it('acepta VITE_AMPLIFY_OUTPUTS con configuración de data', async () => {
    vi.stubEnv('VITE_AMPLIFY_OUTPUTS', JSON.stringify({ version: '1.4', data: { url: 'https://example.invalid/graphql' } }));
    await expect(loadAmplifyOutputs()).resolves.toMatchObject({ data: { url: 'https://example.invalid/graphql' } });
  });
});
