/**
 * Implementación Amplify Gen 2 (us-east-1) de TriajeCloudAdapter.
 * Se carga con import() diferido solo cuando existe amplify_outputs.json o VITE_AMPLIFY_OUTPUTS,
 * así el bundle local no descarga aws-amplify.
 *
 * Flujo (ver .kiro/specs/03-triaje-alertas/design.md):
 *  1. uploadPhoto -> S3 public/reports/<uuid-v4>.jpg (guest: write, sin delete)
 *  2. createRemoteReport -> Report.create (guest: create). El guest no puede fijar campos de triaje.
 *  3. La Lambda clasificar-foto se dispara por DynamoDB Streams (INSERT), llama a Bedrock y
 *     escribe la sugerencia con su rol IAM.
 *  4. classifyPhotoWithVision consulta Report.get hasta que aparece la sugerencia.
 */
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { uploadData } from 'aws-amplify/storage';
import type { Schema } from '../../../amplify/data/resource';
import type { ClassifyRequest, TriajeCloudAdapter, UploadPhotoInput } from './awsTriajeAdapter';
import {
  isFloodLevel,
  isIncidentType,
  isUrgency,
  type RemoteReportSnapshot,
  type SuggestionSource,
  type TriageReport,
  type TriageStatus,
  type TriageSuggestion,
} from './types';

type ReportRecord = Schema['Report']['type'];
type AmplifyConfigInput = Parameters<typeof Amplify.configure>[0];

const POLL_INTERVAL_MS = 1_500;
const CLASSIFY_DEADLINE_MS = 8_000;
const LIST_REFRESH_MS = 15_000;

function isTriageStatus(value: unknown): value is TriageStatus {
  return value === 'PENDIENTE' || value === 'CONFIRMADO' || value === 'DESCARTADO';
}

function isSuggestionSource(value: unknown): value is SuggestionSource {
  return value === 'AI_BEDROCK' || value === 'FALLBACK_LOCAL';
}

/** Convierte la sugerencia escrita por la Lambda. null si aún no existe o es inválida. */
function toSuggestion(rec: ReportRecord): TriageSuggestion | undefined {
  const severity = rec.severidadSugerida;
  const urgency = rec.urgencia;
  const source = rec.origenSugerencia;
  if (!isFloodLevel(severity) || !isUrgency(urgency) || !isSuggestionSource(source)) return undefined;
  const confidence = typeof rec.confianza === 'number' ? Math.max(0, Math.min(1, rec.confianza)) : 0;
  return {
    severity,
    urgency,
    confidence,
    justification: rec.justificacion ?? '',
    source,
    suggestedType: isIncidentType(rec.tipoSugerido) ? rec.tipoSugerido : undefined,
    status: 'SUGERIDO',
    suggestedAt: rec.sugeridoEn ?? rec.updatedAt,
  };
}

export function toRemoteSnapshot(rec: ReportRecord): RemoteReportSnapshot | null {
  if (!isIncidentType(rec.tipoIncidente)) return null;
  const edges = (rec.affectedEdgeIds ?? []).filter((e): e is string => typeof e === 'string');
  return {
    remoteId: rec.id,
    clientReportId: rec.clientReportId,
    position: [rec.lng, rec.lat],
    incidentType: rec.tipoIncidente,
    description: rec.descripcion ?? undefined,
    locationLabel: rec.etiquetaUbicacion ?? undefined,
    s3Key: rec.s3Key ?? undefined,
    affectedEdgeIds: edges,
    reportedAt: rec.reportadoEn,
    triageStatus: isTriageStatus(rec.estado) ? rec.estado : 'PENDIENTE',
    suggestion: toSuggestion(rec),
    finalLevel: isFloodLevel(rec.severidadFinal) ? rec.severidadFinal : undefined,
  };
}

/** UUID v4 con el CSPRNG del navegador (randomUUID solo existe en contextos seguros). */
export function uuidV4(): string {
  if (typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createAmplifyAdapter(outputs: Record<string, unknown>): TriajeCloudAdapter {
  // amplify_outputs.json ya se validó en loadAmplifyOutputs; su forma la define Amplify.
  Amplify.configure(outputs as unknown as AmplifyConfigInput);
  const client = generateClient<Schema>({ authMode: 'identityPool' });

  return {
    isCloudConfigured: () => Promise.resolve(true),

    // El guest tiene write en public/reports/*: cada subida usa un UUID v4 nuevo, así un cliente
    // no puede adivinar ni sobrescribir la foto de otro reporte. El vínculo queda en Report.s3Key.
    async uploadPhoto({ data, contentType }: UploadPhotoInput) {
      const result = await uploadData({
        path: `public/reports/${uuidV4()}.jpg`,
        data,
        options: { contentType },
      }).result;
      return { s3Key: result.path };
    },

    async createRemoteReport(report: TriageReport) {
      const { data, errors } = await client.models.Report.create({
        clientReportId: report.id,
        lat: report.position[1],
        lng: report.position[0],
        tipoIncidente: report.incidentType,
        descripcion: report.description,
        etiquetaUbicacion: report.locationLabel,
        s3Key: report.s3Key,
        affectedEdgeIds: [...report.affectedEdgeIds],
        reportadoEn: report.reportedAt,
      });
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No se pudo crear el reporte remoto');
      return { remoteId: data.id };
    },

    async classifyPhotoWithVision(request: ClassifyRequest) {
      if (!request.remoteId) throw new Error('Falta remoteId para leer la sugerencia del servidor');
      const deadline = Date.now() + CLASSIFY_DEADLINE_MS;
      while (Date.now() < deadline) {
        const { data } = await client.models.Report.get({ id: request.remoteId });
        const suggestion = data ? toSuggestion(data) : undefined;
        if (suggestion) return suggestion;
        await sleep(POLL_INTERVAL_MS);
      }
      throw new Error('La sugerencia del servidor no llegó a tiempo');
    },

    subscribeToReports(onReports, onError) {
      const emit = (records: readonly ReportRecord[]) => {
        const snapshots = records.map(toRemoteSnapshot).filter((s): s is RemoteReportSnapshot => s !== null);
        if (snapshots.length > 0) onReports(snapshots);
      };
      const refresh = async () => {
        try {
          const { data } = await client.models.Report.list({ limit: 200 });
          emit(data);
        } catch (error) {
          onError?.(error);
        }
      };

      // onCreate llega por AppSync. Las sugerencias que escribe la Lambda van directo a DynamoDB
      // y no generan onUpdate, por eso se complementa con un sondeo periódico.
      const subscription = client.models.Report.onCreate().subscribe({
        next: (rec) => emit([rec]),
        error: (error: unknown) => onError?.(error),
      });
      void refresh();
      const timer = setInterval(() => void refresh(), LIST_REFRESH_MS);
      return () => {
        clearInterval(timer);
        subscription.unsubscribe();
      };
    },
  };
}
