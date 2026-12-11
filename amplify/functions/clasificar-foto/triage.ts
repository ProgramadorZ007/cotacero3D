/**
 * Partes puras de la Lambda clasificar-foto (sin SDK), para poder probarlas con Vitest.
 */
import { isInsideChiclayo } from '../../../src/features/triaje/chiclayoLocations';
import {
  INCIDENT_TYPES,
  isFloodLevel,
  isIncidentType,
  isUrgency,
  type IncidentType,
  type Urgency,
} from '../../../src/features/triaje/types';
import type { FloodLevel } from '../../../src/types/domain';

export const TRIAGE_TOOL_NAME = 'registrar_triaje';
export const ALLOWED_KEY_PREFIX = 'public/reports/';
/** Límite de imagen de Bedrock Converse (3.75 MB). */
export const MAX_IMAGE_BYTES = 3_750_000;

export interface VisionTriage {
  tipo: IncidentType;
  severidad: FloodLevel;
  urgencia: Urgency;
  confianza: number;
  justificacion: string;
}

/** Esquema JSON estricto que Bedrock debe rellenar mediante toolUse (sin texto libre). */
export const TRIAGE_TOOL_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    tipo: { type: 'string', enum: [...INCIDENT_TYPES], description: 'Tipo de incidente visible en la foto.' },
    severidad: {
      type: 'integer',
      enum: [1, 2, 3],
      description: '1 normal; 2 anegamiento moderado (15–30 cm estimado); 3 crítico (>30 cm estimado) o vía bloqueada.',
    },
    urgencia: { type: 'string', enum: ['BAJA', 'MEDIA', 'ALTA'] },
    confianza: { type: 'number', minimum: 0, maximum: 1, description: 'Confianza estimada entre 0 y 1.' },
    justificacion: {
      type: 'string',
      maxLength: 280,
      description: 'Una o dos frases en español. Sin centímetros exactos: usar solo los rangos de nivel.',
    },
  },
  required: ['tipo', 'severidad', 'urgencia', 'confianza', 'justificacion'],
  additionalProperties: false,
};

export const SYSTEM_PROMPT = [
  'Eres un asistente de triaje del COER de Chiclayo durante lluvias de El Niño.',
  'Analiza la foto de un reporte ciudadano y llama SIEMPRE a la herramienta registrar_triaje.',
  'Niveles operativos: 1 normal; 2 anegamiento moderado estimado 15–30 cm; 3 crítico estimado >30 cm o vía bloqueada.',
  'Un poste o cable caído sobre la vía o en contacto con agua es nivel 3 y urgencia ALTA.',
  'Nunca escribas centímetros exactos; usa solo los niveles. Si la foto no permite juzgar, usa confianza baja.',
  'Tu resultado es una sugerencia: un operador humano decide.',
].join(' ');

/** Contexto textual (no confiable) del ciudadano, recortado. */
export function buildUserContext(tipoReportado: IncidentType, descripcion: string | undefined, ubicacion: string | undefined): string {
  const clip = (s: string | undefined, n: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  return [
    `Tipo reportado por el ciudadano: ${tipoReportado}.`,
    `Ubicación: ${clip(ubicacion, 120) || 'no indicada'}.`,
    `Descripción del ciudadano (puede ser inexacta): "${clip(descripcion, 400) || 'sin descripción'}".`,
  ].join('\n');
}

/** Valida el input del toolUse campo por campo. null si no cumple el esquema. */
export function parseTriageToolInput(input: unknown): VisionTriage | null {
  if (typeof input !== 'object' || input === null) return null;
  const record = input as Record<string, unknown>;
  const { tipo, severidad, urgencia, confianza, justificacion } = record;
  if (!isIncidentType(tipo) || !isFloodLevel(severidad) || !isUrgency(urgencia)) return null;
  if (typeof confianza !== 'number' || Number.isNaN(confianza)) return null;
  if (typeof justificacion !== 'string' || justificacion.trim() === '') return null;
  return {
    tipo,
    severidad,
    urgencia,
    confianza: Math.max(0, Math.min(1, confianza)),
    justificacion: stripExactCentimeters(justificacion.trim()).slice(0, 280),
  };
}

/**
 * Reemplaza medidas exactas en cm. Solo se conservan los extremos de rango oficiales
 * ("15–30 cm", ">30 cm"), reconocibles porque van precedidos de "–" o ">".
 */
export function stripExactCentimeters(text: string): string {
  return text.replace(/(?<![–>\d.,])\b\d+(?:[.,]\d+)?\s*(?:cm|cent[ií]metros?)(?![a-z])/gi, '(medida no válida: usar nivel estimado)');
}

/** Nombre de tabla a partir del ARN del stream: arn:aws:dynamodb:<r>:<a>:table/<Nombre>/stream/<fecha>. */
export function tableNameFromStreamArn(arn: string | undefined): string | null {
  if (!arn) return null;
  const match = /:table\/([^/]+)\/stream\//.exec(arn);
  return match ? match[1] : null;
}

export interface NewReportImage {
  id: string;
  clientReportId?: string;
  lat?: unknown;
  lng?: unknown;
  tipoIncidente?: unknown;
  descripcion?: unknown;
  etiquetaUbicacion?: unknown;
  s3Key?: unknown;
}

export type ReportValidation =
  | { ok: true; tipo: IncidentType; s3Key: string | null; descripcion?: string; ubicacion?: string }
  | { ok: false; reason: string };

/** Valida lo que escribió el guest antes de gastar Bedrock. */
export function validateNewReport(image: NewReportImage): ReportValidation {
  if (!isIncidentType(image.tipoIncidente)) return { ok: false, reason: 'Tipo de incidente no reconocido.' };
  if (typeof image.lat !== 'number' || typeof image.lng !== 'number' || !isInsideChiclayo([image.lng, image.lat])) {
    return { ok: false, reason: 'Coordenadas fuera del área de Chiclayo.' };
  }
  const key = typeof image.s3Key === 'string' && image.s3Key.startsWith(ALLOWED_KEY_PREFIX) && !image.s3Key.includes('..') ? image.s3Key : null;
  return {
    ok: true,
    tipo: image.tipoIncidente,
    s3Key: key,
    descripcion: typeof image.descripcion === 'string' ? image.descripcion : undefined,
    ubicacion: typeof image.etiquetaUbicacion === 'string' ? image.etiquetaUbicacion : undefined,
  };
}

export function imageFormatFromKey(key: string, contentType: string | undefined): 'jpeg' | 'png' | 'webp' | 'gif' {
  const ct = (contentType ?? '').toLowerCase();
  if (ct.includes('png') || key.endsWith('.png')) return 'png';
  if (ct.includes('webp') || key.endsWith('.webp')) return 'webp';
  if (ct.includes('gif') || key.endsWith('.gif')) return 'gif';
  return 'jpeg';
}
