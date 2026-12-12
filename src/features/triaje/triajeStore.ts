/**
 * Store local-first de triaje (M4). Sin Redux ni Zustand: un store externo
 * con subscribe/getSnapshot que React consume con useSyncExternalStore.
 */
import { useMemo, useSyncExternalStore } from 'react';
import type { EdgeId, FloodLevel, RoadEdge } from '../../types/domain';
import { createDemoReports } from './demoData';
import { DEFAULT_BLOCK_RADIUS_M, getEdgesWithinRadius } from './edgeMatcher';
import {
  TRIAGE_TO_INCIDENT_STATUS,
  URGENCY_RANK,
  type NewReportInput,
  type RemoteReportSnapshot,
  type SyncState,
  type TriageReport,
  type TriageStatus,
  type TriageSuggestion,
} from './types';

// v2: los reportes de demo pasaron a cruces reales del grafo; los datos v1 se descartan.
export const STORAGE_KEY = 'cotacero:triaje:v2';
const STORAGE_VERSION = 2;

/** Subconjunto de la API Storage que usa el store (permite inyectar un falso en pruebas). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TriajeState {
  reports: readonly TriageReport[];
  /** true si el último guardado local falló incluso tras liberar fotos. */
  persistenceError: boolean;
  /** Cantidad de fotos eliminadas para liberar espacio en el último guardado. */
  lastEvictedPhotos: number;
}

export interface TriajeStoreOptions {
  storage?: StorageLike | null;
  now?: () => Date;
  idFactory?: () => string;
  /** Reportes iniciales si no hay nada guardado. Por defecto, los 4 de demo. */
  seed?: () => TriageReport[];
}

interface PersistedPayload {
  version: number;
  reports: TriageReport[];
}

export function isQuotaExceededError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = 'name' in error ? error.name : undefined;
  const code = 'code' in error ? error.code : undefined;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}

/** localStorage si existe y es usable; null en pruebas, SSR o modo privado restringido. */
export function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    const probe = `${STORAGE_KEY}:probe`;
    globalThis.localStorage.setItem(probe, '1');
    globalThis.localStorage.removeItem(probe);
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function defaultId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return `rep-${globalThis.crypto.randomUUID()}`;
  return `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isTriageReportArray(value: unknown): value is TriageReport[] {
  return (
    Array.isArray(value) &&
    value.every(
      (r: unknown) =>
        typeof r === 'object' &&
        r !== null &&
        'id' in r &&
        typeof r.id === 'string' &&
        'triageStatus' in r &&
        'position' in r &&
        Array.isArray(r.position),
    )
  );
}

function withStatus(report: TriageReport, triageStatus: TriageStatus): TriageReport {
  return { ...report, triageStatus, status: TRIAGE_TO_INCIDENT_STATUS[triageStatus] };
}

/** Severidad efectiva para ordenar: final > sugerida > reportada. */
export function effectiveLevel(report: TriageReport): FloodLevel {
  return report.finalLevel ?? report.suggestion?.severity ?? report.reportedLevel;
}

/** Urgencia desc, severidad desc, timestamp asc. Función pura y estable. */
export function compareByUrgency(a: TriageReport, b: TriageReport): number {
  const ua = URGENCY_RANK[a.suggestion?.urgency ?? 'MEDIA'];
  const ub = URGENCY_RANK[b.suggestion?.urgency ?? 'MEDIA'];
  if (ua !== ub) return ub - ua;
  const sa = effectiveLevel(a);
  const sb = effectiveLevel(b);
  if (sa !== sb) return sb - sa;
  const ta = Date.parse(a.reportedAt);
  const tb = Date.parse(b.reportedAt);
  if (ta !== tb) return ta - tb;
  return a.id.localeCompare(b.id);
}

export function createTriajeStore(options: TriajeStoreOptions = {}) {
  const storage = options.storage === undefined ? getBrowserStorage() : options.storage;
  const now = options.now ?? (() => new Date());
  const newId = options.idFactory ?? defaultId;
  const seed = options.seed ?? createDemoReports;
  const listeners = new Set<() => void>();

  function load(): TriageReport[] {
    if (!storage) return seed();
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return seed();
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'version' in parsed &&
        parsed.version === STORAGE_VERSION &&
        'reports' in parsed &&
        isTriageReportArray(parsed.reports)
      ) {
        return parsed.reports;
      }
    } catch {
      // Datos corruptos: se vuelve a la demo sin romper la app.
    }
    return seed();
  }

  let state: TriajeState = { reports: load(), persistenceError: false, lastEvictedPhotos: 0 };

  /** Elimina la foto Data URL del reporte más antiguo que todavía la tenga. */
  function evictOldestPhoto(reports: readonly TriageReport[]): TriageReport[] | null {
    let oldestIndex = -1;
    for (let i = 0; i < reports.length; i += 1) {
      if (!reports[i].photoDataUrl) continue;
      if (oldestIndex === -1 || Date.parse(reports[i].reportedAt) < Date.parse(reports[oldestIndex].reportedAt)) {
        oldestIndex = i;
      }
    }
    if (oldestIndex === -1) return null;
    return reports.map((r, i) => (i === oldestIndex ? { ...r, photoDataUrl: undefined, photoEvicted: true } : r));
  }

  /** Guarda en localStorage. Ante cuota llena libera fotos antiguas y reintenta. Nunca lanza. */
  function persist(reports: readonly TriageReport[]): TriajeState {
    if (!storage) return { reports, persistenceError: false, lastEvictedPhotos: 0 };
    let current: readonly TriageReport[] = reports;
    let evicted = 0;
    for (;;) {
      try {
        const payload: PersistedPayload = { version: STORAGE_VERSION, reports: [...current] };
        storage.setItem(STORAGE_KEY, JSON.stringify(payload));
        return { reports: current, persistenceError: false, lastEvictedPhotos: evicted };
      } catch (error) {
        if (!isQuotaExceededError(error)) return { reports: current, persistenceError: true, lastEvictedPhotos: evicted };
        const next = evictOldestPhoto(current);
        if (!next) return { reports: current, persistenceError: true, lastEvictedPhotos: evicted };
        current = next;
        evicted += 1;
      }
    }
  }

  function commit(reports: readonly TriageReport[]): void {
    state = persist(reports);
    for (const listener of listeners) listener();
  }

  function update(id: string, fn: (r: TriageReport) => TriageReport | null): TriageReport | null {
    const index = state.reports.findIndex((r) => r.id === id);
    if (index === -1) return null;
    const next = fn(state.reports[index]);
    if (!next) return null;
    const reports = [...state.reports];
    reports[index] = next;
    commit(reports);
    // Tras commit la foto pudo liberarse por cuota: se devuelve la versión guardada.
    return state.reports[index];
  }

  function nowIso(): string {
    return now().toISOString();
  }

  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getSnapshot(): TriajeState {
      return state;
    },

    getReports(): readonly TriageReport[] {
      return state.reports;
    },

    getReport(id: string): TriageReport | undefined {
      return state.reports.find((r) => r.id === id);
    },

    /** Crea un reporte PENDIENTE. La sugerencia (si viene) queda como SUGERIDO. */
    createReport(input: NewReportInput): TriageReport {
      const report: TriageReport = {
        id: newId(),
        position: input.position,
        nearestEdgeId: input.affectedEdgeIds?.[0],
        reportedLevel: input.suggestion?.severity ?? 2,
        description: input.description?.trim() || undefined,
        reportedAt: nowIso(),
        status: TRIAGE_TO_INCIDENT_STATUS.PENDIENTE,
        incidentType: input.incidentType,
        triageStatus: 'PENDIENTE',
        locationLabel: input.locationLabel,
        affectedEdgeIds: [...new Set(input.affectedEdgeIds ?? [])],
        photoDataUrl: input.photoDataUrl,
        photoEvicted: false,
        suggestion: input.suggestion,
        syncState: 'LOCAL',
      };
      commit([...state.reports, report]);
      return report;
    },

    /** Aplica una sugerencia automática. Solo sobre PENDIENTES; nunca confirma. */
    applyAiSuggestion(id: string, suggestion: TriageSuggestion): TriageReport | null {
      return update(id, (r) =>
        r.triageStatus === 'PENDIENTE'
          ? { ...r, suggestion: { ...suggestion, status: 'SUGERIDO' }, reportedLevel: suggestion.severity }
          : null,
      );
    },

    /** Confirmación humana. El nivel final es el ajustado por el operador o el sugerido. */
    confirmReport(id: string, levelOverride?: FloodLevel, operatorNote?: string): TriageReport | null {
      return update(id, (r) => {
        if (r.triageStatus !== 'PENDIENTE') return null;
        const finalLevel = levelOverride ?? r.suggestion?.severity ?? r.reportedLevel;
        return {
          ...withStatus(r, 'CONFIRMADO'),
          finalLevel,
          operatorNote: operatorNote?.trim() || undefined,
          processedAt: nowIso(),
        };
      });
    },

    discardReport(id: string, operatorNote?: string): TriageReport | null {
      return update(id, (r) =>
        r.triageStatus === 'PENDIENTE'
          ? { ...withStatus(r, 'DESCARTADO'), operatorNote: operatorNote?.trim() || undefined, processedAt: nowIso() }
          : null,
      );
    },

    setSyncState(id: string, syncState: SyncState, patch: Partial<Pick<TriageReport, 'remoteId' | 's3Key'>> = {}): TriageReport | null {
      return update(id, (r) => ({ ...r, syncState, ...patch }));
    },

    /**
     * Integra reportes remotos (otros ciudadanos u otra pestaña).
     * Un remoto con el mismo clientReportId actualiza la sugerencia del local si este sigue PENDIENTE.
     */
    mergeRemoteReports(snapshots: readonly RemoteReportSnapshot[]): void {
      if (snapshots.length === 0) return;
      let changed = false;
      const byId = new Map(state.reports.map((r) => [r.id, r] as const));
      for (const s of snapshots) {
        const existing = byId.get(s.clientReportId);
        if (existing) {
          if (existing.triageStatus !== 'PENDIENTE') continue;
          const betterSuggestion =
            s.suggestion && existing.suggestion?.source !== 'AI_BEDROCK' ? s.suggestion : undefined;
          const remotelyProcessed = s.triageStatus !== 'PENDIENTE';
          if (!betterSuggestion && !remotelyProcessed && existing.remoteId === s.remoteId) continue;
          const merged: TriageReport = {
            ...existing,
            remoteId: s.remoteId,
            s3Key: s.s3Key ?? existing.s3Key,
            suggestion: betterSuggestion ?? existing.suggestion,
            reportedLevel: betterSuggestion?.severity ?? existing.reportedLevel,
            syncState: 'SINCRONIZADO',
          };
          byId.set(
            existing.id,
            remotelyProcessed ? { ...withStatus(merged, s.triageStatus), finalLevel: s.finalLevel } : merged,
          );
          changed = true;
        } else {
          byId.set(s.clientReportId, {
            id: s.clientReportId,
            position: s.position,
            nearestEdgeId: s.affectedEdgeIds[0],
            reportedLevel: s.finalLevel ?? s.suggestion?.severity ?? 2,
            description: s.description,
            reportedAt: s.reportedAt,
            status: TRIAGE_TO_INCIDENT_STATUS[s.triageStatus],
            incidentType: s.incidentType,
            triageStatus: s.triageStatus,
            locationLabel: s.locationLabel,
            affectedEdgeIds: s.affectedEdgeIds,
            photoEvicted: false,
            s3Key: s.s3Key,
            suggestion: s.suggestion,
            finalLevel: s.finalLevel,
            syncState: 'REMOTO',
            remoteId: s.remoteId,
          });
          changed = true;
        }
      }
      if (changed) commit([...byId.values()]);
    },

    /** Restaura los 4 reportes de demostración. */
    resetDemoData(): void {
      commit(seed());
    },

    getPendingSortedByUrgency(): TriageReport[] {
      return state.reports.filter((r) => r.triageStatus === 'PENDIENTE').sort(compareByUrgency);
    },

    getProcessed(): TriageReport[] {
      return state.reports
        .filter((r) => r.triageStatus !== 'PENDIENTE')
        .sort((a, b) => Date.parse(b.processedAt ?? b.reportedAt) - Date.parse(a.processedAt ?? a.reportedAt));
    },

    getConfirmed(): TriageReport[] {
      return state.reports.filter((r) => r.triageStatus === 'CONFIRMADO');
    },

    /**
     * IDs únicos de TODAS las aristas bloqueadas por reportes CONFIRMADOS en Nivel 3.
     * Con `edges`, suma las aristas a ≤ 25 m de cada reporte a sus aristas manuales.
     */
    getBlockedEdgeIdsByReports(edges?: readonly RoadEdge[], radiusMeters: number = DEFAULT_BLOCK_RADIUS_M): EdgeId[] {
      return blockedEdgeIds(state.reports, edges, radiusMeters);
    },
  };
}

/** Versión pura de getBlockedEdgeIdsByReports para usar con cualquier lista. */
export function blockedEdgeIds(
  reports: readonly TriageReport[],
  edges?: readonly RoadEdge[],
  radiusMeters: number = DEFAULT_BLOCK_RADIUS_M,
): EdgeId[] {
  const ids = new Set<EdgeId>();
  for (const r of reports) {
    if (r.triageStatus !== 'CONFIRMADO' || r.finalLevel !== 3) continue;
    for (const id of r.affectedEdgeIds) ids.add(id);
    if (edges && edges.length > 0) {
      for (const id of getEdgesWithinRadius(r.position, edges, radiusMeters)) ids.add(id);
    }
  }
  return [...ids].sort();
}

export type TriajeStore = ReturnType<typeof createTriajeStore>;

let defaultStore: TriajeStore | null = null;

/** Store compartido de la app (se crea al primer uso). */
export function getTriajeStore(): TriajeStore {
  defaultStore ??= createTriajeStore();
  return defaultStore;
}

/** Hook reactivo: los componentes se actualizan al instante sin recargar. */
export function useTriajeStore(store: TriajeStore = getTriajeStore()) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const derived = useMemo(
    () => ({
      pending: snapshot.reports.filter((r) => r.triageStatus === 'PENDIENTE').sort(compareByUrgency),
      processed: snapshot.reports
        .filter((r) => r.triageStatus !== 'PENDIENTE')
        .sort((a, b) => Date.parse(b.processedAt ?? b.reportedAt) - Date.parse(a.processedAt ?? a.reportedAt)),
      confirmed: snapshot.reports.filter((r) => r.triageStatus === 'CONFIRMADO'),
    }),
    [snapshot],
  );
  return { ...snapshot, ...derived, store };
}
