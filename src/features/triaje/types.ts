/**
 * Tipos de triaje (M4) construidos sobre src/types/domain.ts.
 * Solo tipos: sin dependencias de React ni del DOM.
 * No modificar domain.ts: aquí se extiende con tipos utilitarios.
 */
import type {
  EdgeId,
  FloodLevel,
  IncidentReport,
  IncidentStatus,
  LngLat,
} from '../../types/domain';

export const INCIDENT_TYPES = [
  'aniego_no_registrado',
  'via_puente_bloqueado',
  'poste_cable_caido',
] as const;

/** Tipo de incidente que puede reportar un ciudadano. */
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const INCIDENT_TYPE_LABELS: Readonly<Record<IncidentType, string>> = {
  aniego_no_registrado: 'Aniego no registrado',
  via_puente_bloqueado: 'Vía o puente bloqueado',
  poste_cable_caido: 'Poste o cable caído',
};

export function isIncidentType(value: unknown): value is IncidentType {
  return typeof value === 'string' && (INCIDENT_TYPES as readonly string[]).includes(value);
}

/** Estado del flujo de triaje. */
export type TriageStatus = 'PENDIENTE' | 'CONFIRMADO' | 'DESCARTADO';

/** Equivalencia con el estado del dominio para que el reporte siga siendo un IncidentReport válido. */
export const TRIAGE_TO_INCIDENT_STATUS: Readonly<Record<TriageStatus, IncidentStatus>> = {
  PENDIENTE: 'pendiente',
  CONFIRMADO: 'verificado',
  DESCARTADO: 'descartado',
};

export type Urgency = 'BAJA' | 'MEDIA' | 'ALTA';

export const URGENCY_RANK: Readonly<Record<Urgency, number>> = { BAJA: 1, MEDIA: 2, ALTA: 3 };

export function isUrgency(value: unknown): value is Urgency {
  return value === 'BAJA' || value === 'MEDIA' || value === 'ALTA';
}

export function isFloodLevel(value: unknown): value is FloodLevel {
  return value === 1 || value === 2 || value === 3;
}

/** Origen de una sugerencia automática. */
export type SuggestionSource = 'AI_BEDROCK' | 'FALLBACK_LOCAL';

/** Sugerencia automática. Nunca se aplica como decisión final sin un operador. */
export interface TriageSuggestion {
  severity: FloodLevel;
  urgency: Urgency;
  /** Confianza estimada entre 0 y 1. */
  confidence: number;
  justification: string;
  source: SuggestionSource;
  /** Tipo de incidente que infiere el clasificador (puede diferir del elegido). */
  suggestedType?: IncidentType;
  /** Siempre SUGERIDO: la confirmación es humana. */
  status: 'SUGERIDO';
  suggestedAt: string;
}

/** Estado de sincronización con la nube. */
export type SyncState = 'LOCAL' | 'SINCRONIZANDO' | 'SINCRONIZADO' | 'ERROR_SYNC' | 'REMOTO';

/** Reporte ciudadano con datos de triaje. Es asignable a IncidentReport. */
export interface TriageReport extends IncidentReport {
  incidentType: IncidentType;
  triageStatus: TriageStatus;
  /** Etiqueta legible de la ubicación (calle o intersección). */
  locationLabel?: string;
  /** Aristas afectadas estimadas (manuales, precargadas o calculadas con edgeMatcher). */
  affectedEdgeIds: readonly EdgeId[];
  /** Foto comprimida como Data URL. Puede eliminarse si el almacenamiento local se llena. */
  photoDataUrl?: string;
  /** true si la foto se eliminó para liberar espacio local; los metadatos se conservan. */
  photoEvicted: boolean;
  /** Clave del objeto en S3 si la foto se subió. */
  s3Key?: string;
  suggestion?: TriageSuggestion;
  /** Nivel fijado por el operador al confirmar. */
  finalLevel?: FloodLevel;
  operatorNote?: string;
  processedAt?: string;
  syncState: SyncState;
  /** ID del registro remoto (modelo Report de Amplify). */
  remoteId?: string;
}

/** Datos que entrega la Vista Ciudadano para crear un reporte. */
export interface NewReportInput {
  position: LngLat;
  incidentType: IncidentType;
  description?: string;
  locationLabel?: string;
  photoDataUrl?: string;
  affectedEdgeIds?: readonly EdgeId[];
  suggestion?: TriageSuggestion;
}

/** Contexto mínimo que usa el clasificador. */
export interface ClassificationInput {
  incidentType: IncidentType;
  description?: string;
  locationLabel?: string;
}

/** Instantánea de un reporte remoto (modelo Report) ya normalizada. */
export interface RemoteReportSnapshot {
  remoteId: string;
  clientReportId: string;
  position: LngLat;
  incidentType: IncidentType;
  description?: string;
  locationLabel?: string;
  s3Key?: string;
  affectedEdgeIds: readonly EdgeId[];
  reportedAt: string;
  triageStatus: TriageStatus;
  suggestion?: TriageSuggestion;
  finalLevel?: FloodLevel;
}
