import { describe, expect, it, vi } from 'vitest';
import type { LngLat, RoadEdge } from '../../types/domain';
import { STORAGE_KEY, createTriajeStore, isQuotaExceededError, type StorageLike } from './triajeStore';

const quotaError = () => Object.assign(new Error('quota'), { name: 'QuotaExceededError' });

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** Lanza QuotaExceededError las primeras `failures` veces. */
function flakyStorage(failures: number): StorageLike & { calls: number } {
  const inner = memoryStorage();
  const s: StorageLike & { calls: number } = {
    calls: 0,
    getItem: inner.getItem,
    removeItem: inner.removeItem,
    setItem(k: string, v: string) {
      s.calls += 1;
      if (s.calls <= failures) throw quotaError();
      inner.setItem(k, v);
    },
  };
  return s;
}

const fixedNow = () => new Date('2026-02-14T12:00:00.000Z');

function newStore(storage: StorageLike | null = null) {
  let n = 0;
  return createTriajeStore({ storage, now: fixedNow, idFactory: () => `rep-${++n}` });
}

describe('triajeStore: datos precargados', () => {
  it('inicia con 4 reportes PENDIENTES de Chiclayo con foto SVG', () => {
    const store = newStore();
    const reports = store.getReports();
    expect(reports).toHaveLength(4);
    expect(reports.every((r) => r.triageStatus === 'PENDIENTE' && r.status === 'pendiente')).toBe(true);
    expect(reports.every((r) => r.photoDataUrl?.startsWith('data:image/svg+xml'))).toBe(true);
    const labels = reports.map((r) => r.locationLabel ?? '').join(' | ');
    for (const place of ['Elvira García', 'Bolognesi', 'Sáenz Peña', 'Hospital Regional']) expect(labels).toContain(place);
  });

  it('ordena pendientes por urgencia desc, severidad desc y hora asc', () => {
    expect(newStore().getPendingSortedByUrgency().map((r) => r.id)).toEqual([
      'demo-bolognesi', // ALTA, 3, 11:10
      'demo-hospital', // ALTA, 3, 11:40
      'demo-saenz-pena', // ALTA, 2
      'demo-elvira-garcia', // MEDIA
    ]);
  });
});

describe('triajeStore: confirmación y bloqueo', () => {
  it('confirmar en Nivel 3 bloquea todas las aristas del reporte', () => {
    const store = newStore();
    const confirmed = store.confirmReport('demo-hospital', 3, '  acceso cerrado  ');
    expect(confirmed?.triageStatus).toBe('CONFIRMADO');
    expect(confirmed?.status).toBe('verificado');
    expect(confirmed?.finalLevel).toBe(3);
    expect(confirmed?.operatorNote).toBe('acceso cerrado');
    // Aristas reales del grafo a ≤ 25 m del acceso al Hospital Las Mercedes (nodo n1254).
    expect(store.getBlockedEdgeIdsByReports()).toEqual(['e1378', 'e1379']);
    expect(store.getPendingSortedByUrgency()).toHaveLength(3);
  });

  it('confirmar en Nivel 2 no bloquea y el override del operador manda', () => {
    const store = newStore();
    store.confirmReport('demo-bolognesi', 2);
    expect(store.getReport('demo-bolognesi')?.finalLevel).toBe(2);
    expect(store.getBlockedEdgeIdsByReports()).toEqual([]);
  });

  it('sin override usa la severidad sugerida', () => {
    const store = newStore();
    expect(store.confirmReport('demo-bolognesi')?.finalLevel).toBe(3);
  });

  it('con grafo suma las aristas a ≤25 m y devuelve IDs únicos', () => {
    const store = newStore();
    const hospital = store.getReport('demo-hospital');
    if (!hospital) throw new Error('falta demo');
    const [lng, lat] = hospital.position;
    const near = (id: string, dLat: number): RoadEdge => ({
      id,
      from: 'a',
      to: 'b',
      lengthM: 100,
      level: 1,
      geometry: [[lng - 0.001, lat + dLat], [lng + 0.001, lat + dLat]] satisfies LngLat[],
    });
    const edges = [near('cerca-1', 0.00008), near('cerca-2', -0.00012), near('lejos', 0.001), near('e1378', 0)];
    store.confirmReport('demo-hospital', 3);
    expect(store.getBlockedEdgeIdsByReports(edges)).toEqual(['cerca-1', 'cerca-2', 'e1378', 'e1379']);
  });

  it('descartar saca el reporte de la cola y no bloquea', () => {
    const store = newStore();
    const discarded = store.discardReport('demo-bolognesi', 'duplicado');
    expect(discarded?.triageStatus).toBe('DESCARTADO');
    expect(discarded?.status).toBe('descartado');
    expect(store.getPendingSortedByUrgency().map((r) => r.id)).not.toContain('demo-bolognesi');
    expect(store.confirmReport('demo-bolognesi', 3)).toBeNull();
    expect(store.getBlockedEdgeIdsByReports()).toEqual([]);
  });

  it('applyAiSuggestion no confirma y no toca procesados', () => {
    const store = newStore();
    const ai = {
      severity: 1 as const,
      urgency: 'BAJA' as const,
      confidence: 0.9,
      justification: 'Calzada seca.',
      source: 'AI_BEDROCK' as const,
      status: 'SUGERIDO' as const,
      suggestedAt: '2026-02-14T12:00:00.000Z',
    };
    expect(store.applyAiSuggestion('demo-elvira-garcia', ai)?.triageStatus).toBe('PENDIENTE');
    expect(store.getReport('demo-elvira-garcia')?.reportedLevel).toBe(1);
    store.discardReport('demo-hospital');
    expect(store.applyAiSuggestion('demo-hospital', ai)).toBeNull();
  });

  it('resetDemoData restaura los 4 pendientes', () => {
    const store = newStore();
    store.confirmReport('demo-hospital', 3);
    store.createReport({ position: [-79.84, -6.77], incidentType: 'via_puente_bloqueado' });
    store.resetDemoData();
    expect(store.getPendingSortedByUrgency()).toHaveLength(4);
    expect(store.getBlockedEdgeIdsByReports()).toEqual([]);
  });

  it('notifica a los suscriptores y cambia la referencia del snapshot', () => {
    const store = newStore();
    const listener = vi.fn();
    const before = store.getSnapshot();
    const unsubscribe = store.subscribe(listener);
    store.discardReport('demo-hospital');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).not.toBe(before);
    unsubscribe();
    store.discardReport('demo-bolognesi');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('triajeStore: persistencia', () => {
  it('guarda en la clave versionada y recarga', () => {
    const storage = memoryStorage();
    const store = newStore(storage);
    const created = store.createReport({ position: [-79.84, -6.77], incidentType: 'aniego_no_registrado', description: 'agua' });
    expect(created.triageStatus).toBe('PENDIENTE');
    expect(created.reportedAt).toBe('2026-02-14T12:00:00.000Z');
    const raw = storage.data.get(STORAGE_KEY);
    expect(raw).toBeDefined();
    expect(JSON.parse(raw ?? '{}').version).toBe(2);
    expect(newStore(storage).getReports()).toHaveLength(5);
  });

  it('datos corruptos vuelven a la demo sin lanzar', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{no es json');
    expect(newStore(storage).getReports()).toHaveLength(4);
  });

  it('ante QuotaExceededError descarta las fotos más antiguas, conserva metadatos y reintenta', () => {
    const storage = flakyStorage(2);
    const store = newStore(storage);
    expect(() => store.discardReport('demo-saenz-pena')).not.toThrow();
    const state = store.getSnapshot();
    expect(state.persistenceError).toBe(false);
    expect(state.lastEvictedPhotos).toBe(2);
    // Las dos más antiguas: Elvira (10:50) y Bolognesi (11:10).
    for (const id of ['demo-elvira-garcia', 'demo-bolognesi']) {
      const r = store.getReport(id);
      expect(r?.photoEvicted).toBe(true);
      expect(r?.photoDataUrl).toBeUndefined();
      expect(r?.locationLabel).toBeTruthy();
      expect(r?.suggestion).toBeDefined();
    }
    expect(store.getReport('demo-hospital')?.photoEvicted).toBe(false);
    expect(store.getReport('demo-saenz-pena')?.triageStatus).toBe('DESCARTADO');
    expect(storage.calls).toBe(3);
  });

  it('si la cuota sigue llena sin fotos que liberar, marca persistenceError y no lanza', () => {
    const storage = flakyStorage(Number.POSITIVE_INFINITY);
    const store = newStore(storage);
    expect(() => store.confirmReport('demo-hospital', 3)).not.toThrow();
    expect(store.getSnapshot().persistenceError).toBe(true);
    expect(store.getReport('demo-hospital')?.triageStatus).toBe('CONFIRMADO');
    expect(store.getReports().every((r) => r.photoEvicted)).toBe(true);
  });

  it('reconoce variantes del error de cuota', () => {
    expect(isQuotaExceededError(quotaError())).toBe(true);
    expect(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isQuotaExceededError({ code: 22 })).toBe(true);
    expect(isQuotaExceededError(new Error('otro'))).toBe(false);
  });
});
