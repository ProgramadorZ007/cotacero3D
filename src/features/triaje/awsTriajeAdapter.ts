/**
 * Adaptador cloud de triaje con respaldo local transparente.
 *
 * Regla: el reporte SIEMPRE se crea primero en el store local con una sugerencia
 * FALLBACK_LOCAL. La nube solo puede mejorar esa sugerencia; si falla o tarda,
 * el reporte sigue PENDIENTE con su sugerencia local y nunca queda huérfano.
 */
import { classifyLocally } from './localClassifier';
import type { TriajeStore } from './triajeStore';
import type {
  ClassificationInput,
  NewReportInput,
  RemoteReportSnapshot,
  TriageReport,
  TriageSuggestion,
} from './types';

export const CLOUD_TIMEOUT_MS = 8_000;

export interface UploadPhotoInput {
  reportId: string;
  data: Blob | Uint8Array;
  contentType: string;
}

export interface ClassifyRequest extends ClassificationInput {
  /** ID remoto del reporte; la Lambda escribe ahí la sugerencia. */
  remoteId?: string;
  s3Key?: string;
}

export interface TriajeCloudAdapter {
  /** true solo si hay configuración Amplify válida. No lanza. */
  isCloudConfigured(): Promise<boolean>;
  uploadPhoto(input: UploadPhotoInput): Promise<{ s3Key: string }>;
  createRemoteReport(report: TriageReport): Promise<{ remoteId: string }>;
  /** Sugerencia de Bedrock (vía Lambda server-side). Rechaza si no llega. */
  classifyPhotoWithVision(request: ClassifyRequest): Promise<TriageSuggestion>;
  /** Escucha reportes remotos. Devuelve la función para cancelar. */
  subscribeToReports(onReports: (reports: RemoteReportSnapshot[]) => void, onError?: (error: unknown) => void): () => void;
}

export class CloudUnavailableError extends Error {
  constructor(message = 'Servicio cloud no configurado') {
    super(message);
    this.name = 'CloudUnavailableError';
  }
}

export class CloudTimeoutError extends Error {
  constructor(ms: number) {
    super(`La nube no respondió en ${ms} ms`);
    this.name = 'CloudTimeoutError';
  }
}

/** Rechaza con CloudTimeoutError si la promesa no termina a tiempo. */
export function withTimeout<T>(promise: Promise<T>, ms: number = CLOUD_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new CloudTimeoutError(ms)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Adaptador sin nube: todo es local e inmediato. */
export function createLocalAdapter(): TriajeCloudAdapter {
  const unavailable = () => Promise.reject(new CloudUnavailableError());
  return {
    isCloudConfigured: () => Promise.resolve(false),
    uploadPhoto: unavailable,
    createRemoteReport: unavailable,
    classifyPhotoWithVision: unavailable,
    subscribeToReports: () => () => undefined,
  };
}

/**
 * Sugerencia con respaldo: Bedrock si la nube está activa y responde a tiempo;
 * si no, el clasificador local, sin propagar errores.
 */
export async function suggestWithFallback(
  adapter: TriajeCloudAdapter,
  request: ClassifyRequest,
  timeoutMs: number = CLOUD_TIMEOUT_MS,
): Promise<TriageSuggestion> {
  try {
    if (await withTimeout(adapter.isCloudConfigured(), timeoutMs)) {
      return await withTimeout(adapter.classifyPhotoWithVision(request), timeoutMs);
    }
  } catch {
    // Red, CORS, timeout o credenciales: se usa el respaldo local.
  }
  return classifyLocally(request);
}

export interface SubmitInput extends Omit<NewReportInput, 'suggestion'> {
  /** Foto comprimida para S3. */
  photoBlob?: Blob;
}

export interface SubmitResult {
  /** Reporte local creado al instante (PENDIENTE). */
  report: TriageReport;
  /** Termina cuando acaba el intento cloud. Nunca rechaza. */
  cloud: Promise<{ synced: boolean; suggestionSource: TriageSuggestion['source'] }>;
}

/**
 * Crea el reporte local de inmediato y luego intenta subirlo a la nube en segundo plano.
 * La UI puede mostrar la confirmación sin esperar a `cloud`.
 */
export function submitReportWithFallback(
  store: TriajeStore,
  adapter: TriajeCloudAdapter,
  input: SubmitInput,
  timeoutMs: number = CLOUD_TIMEOUT_MS,
): SubmitResult {
  const { photoBlob, ...reportInput } = input;
  const localSuggestion = classifyLocally(reportInput);
  const report = store.createReport({ ...reportInput, suggestion: localSuggestion });

  const cloud = (async () => {
    let configured: boolean;
    try {
      configured = await withTimeout(adapter.isCloudConfigured(), timeoutMs);
    } catch {
      configured = false;
    }
    if (!configured) return { synced: false, suggestionSource: 'FALLBACK_LOCAL' as const };

    store.setSyncState(report.id, 'SINCRONIZANDO');
    try {
      let s3Key: string | undefined;
      if (photoBlob) {
        s3Key = (await withTimeout(adapter.uploadPhoto({ reportId: report.id, data: photoBlob, contentType: photoBlob.type || 'image/jpeg' }), timeoutMs)).s3Key;
      }
      const current = store.getReport(report.id) ?? report;
      const { remoteId } = await withTimeout(adapter.createRemoteReport({ ...current, s3Key }), timeoutMs);
      store.setSyncState(report.id, 'SINCRONIZADO', { remoteId, s3Key });

      try {
        const ai = await withTimeout(adapter.classifyPhotoWithVision({ ...reportInput, remoteId, s3Key }), timeoutMs);
        store.applyAiSuggestion(report.id, ai);
        return { synced: true, suggestionSource: ai.source };
      } catch {
        // La Lambda puede terminar después; la suscripción traerá la sugerencia. Mientras, queda la local.
        return { synced: true, suggestionSource: 'FALLBACK_LOCAL' as const };
      }
    } catch {
      store.setSyncState(report.id, 'ERROR_SYNC');
      return { synced: false, suggestionSource: 'FALLBACK_LOCAL' as const };
    }
  })();

  return { report, cloud };
}

/** Lee la configuración Amplify disponible: amplify_outputs.json o VITE_AMPLIFY_OUTPUTS. */
export async function loadAmplifyOutputs(): Promise<Record<string, unknown> | null> {
  const env: Record<string, string | boolean | undefined> = import.meta.env;
  if (env.VITE_COTACERO_CLOUD === 'off') return null;

  const fromEnv = env.VITE_AMPLIFY_OUTPUTS;
  if (typeof fromEnv === 'string' && fromEnv.trim().startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(fromEnv);
      if (isAmplifyOutputs(parsed)) return parsed;
    } catch {
      return null;
    }
  }

  // import.meta.glob no falla si el archivo no existe: devuelve un objeto vacío.
  const modules = import.meta.glob<{ default: unknown }>('/amplify_outputs.json');
  const loader = Object.values(modules)[0];
  if (!loader) return null;
  try {
    const mod = await loader();
    return isAmplifyOutputs(mod.default) ? mod.default : null;
  } catch {
    return null;
  }
}

function isAmplifyOutputs(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && ('data' in value || 'storage' in value);
}

let cachedAdapter: Promise<TriajeCloudAdapter> | null = null;

/**
 * Adaptador por defecto: Amplify si hay configuración; si no, local.
 * La librería aws-amplify solo se descarga cuando hay configuración.
 */
export function getDefaultTriajeAdapter(): Promise<TriajeCloudAdapter> {
  cachedAdapter ??= (async () => {
    try {
      const outputs = await loadAmplifyOutputs();
      if (!outputs) return createLocalAdapter();
      const { createAmplifyAdapter } = await import('./amplifyCloudAdapter');
      return createAmplifyAdapter(outputs);
    } catch {
      return createLocalAdapter();
    }
  })();
  return cachedAdapter;
}

/** Envoltura síncrona para la UI: delega en el adaptador por defecto cuando esté listo. */
export function createLazyDefaultAdapter(): TriajeCloudAdapter {
  const ready = getDefaultTriajeAdapter();
  return {
    isCloudConfigured: () => ready.then((a) => a.isCloudConfigured()).catch(() => false),
    uploadPhoto: (input) => ready.then((a) => a.uploadPhoto(input)),
    createRemoteReport: (report) => ready.then((a) => a.createRemoteReport(report)),
    classifyPhotoWithVision: (request) => ready.then((a) => a.classifyPhotoWithVision(request)),
    subscribeToReports: (onReports, onError) => {
      let cancel: (() => void) | null = null;
      let cancelled = false;
      void ready.then((a) => {
        if (!cancelled) cancel = a.subscribeToReports(onReports, onError);
      });
      return () => {
        cancelled = true;
        cancel?.();
      };
    },
  };
}
