/**
 * Boletines hiperlocales (M5). Funciones puras y deterministas: misma entrada, mismo texto.
 * Regla de producto: solo niveles operativos con rangos estimados. Nunca centímetros exactos.
 */
import type { FloodLevel } from '../../types/domain';
import { INCIDENT_TYPE_LABELS, type IncidentType, type TriageReport } from '../triaje/types';

export type AlertChannel = 'SMS_WHATSAPP' | 'COMUNICADO_COER';

export const EXECUTIVE_SUMMARY_MODEL_ID = 'us.amazon.nova-lite-v1:0';

export interface AlternateRoute {
  /** Nombre corto, p. ej. "Ruta alterna A". */
  label: string;
  /** Recorrido sugerido, p. ej. "Av. Grau → Av. Luis Gonzales". */
  description: string;
  /** Perfil al que aplica (ambulancia, peatón...). */
  profile?: string;
}

export interface BulletinInput {
  reports: readonly TriageReport[];
  /** Hora del boletín. Se recibe para que el resultado sea determinista. */
  generatedAt: Date;
  alternateRoutes?: readonly AlternateRoute[];
  areaName?: string;
  bulletinNumber?: number;
}

export interface StreetStatus {
  label: string;
  level: FloodLevel;
  incidentTypes: IncidentType[];
  reportCount: number;
  edgeCount: number;
}

export interface Bulletin {
  channel: AlertChannel;
  text: string;
  overallLevel: FloodLevel;
  streets: StreetStatus[];
  generatedAtLabel: string;
  confirmedCount: number;
}

/** Textos oficiales de nivel. Los únicos valores en cm permitidos son estos rangos. */
export const LEVEL_TEXT: Readonly<Record<FloodLevel, string>> = {
  1: 'Nivel 1 (Verde): tránsito normal',
  2: 'Nivel 2 (Ámbar): anegamiento moderado, 15–30 cm estimado',
  3: 'Nivel 3 (Rojo): crítico, >30 cm estimado, vía bloqueada',
};

export const LEVEL_SHORT: Readonly<Record<FloodLevel, string>> = {
  1: 'Nivel 1 (normal)',
  2: 'Nivel 2 (15–30 cm estimado)',
  3: 'Nivel 3 (>30 cm estimado, vía bloqueada)',
};

const TYPE_ADVICE: Readonly<Record<IncidentType, string>> = {
  aniego_no_registrado: 'No cruce a pie ni en vehículo por zonas con agua.',
  via_puente_bloqueado: 'Use rutas alternas; la vía o el puente no es transitable.',
  poste_cable_caido: 'No se acerque al poste o cable: riesgo eléctrico. Avise a Electronorte.',
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Hora de Lima (UTC−5, sin horario de verano) sin depender de Intl ni de la zona del equipo. */
export function formatLimaDateTime(date: Date): string {
  const lima = new Date(date.getTime() - 5 * 60 * 60 * 1000);
  return `${pad(lima.getUTCDate())}/${pad(lima.getUTCMonth() + 1)}/${lima.getUTCFullYear()} ${pad(lima.getUTCHours())}:${pad(lima.getUTCMinutes())}`;
}

function levelOf(report: TriageReport): FloodLevel {
  return report.finalLevel ?? report.suggestion?.severity ?? report.reportedLevel;
}

/** Agrupa reportes CONFIRMADOS por calle. Orden: nivel desc, nombre asc. */
export function summarizeStreets(reports: readonly TriageReport[]): StreetStatus[] {
  const byLabel = new Map<string, StreetStatus>();
  for (const r of reports) {
    if (r.triageStatus !== 'CONFIRMADO') continue;
    const label = r.locationLabel?.trim() || `Punto ${r.position[1].toFixed(4)}, ${r.position[0].toFixed(4)}`;
    const level = levelOf(r);
    const prev = byLabel.get(label);
    if (prev) {
      if (level > prev.level) prev.level = level;
      if (!prev.incidentTypes.includes(r.incidentType)) prev.incidentTypes.push(r.incidentType);
      prev.reportCount += 1;
      prev.edgeCount += r.affectedEdgeIds.length;
    } else {
      byLabel.set(label, { label, level, incidentTypes: [r.incidentType], reportCount: 1, edgeCount: r.affectedEdgeIds.length });
    }
  }
  return [...byLabel.values()]
    .map((s) => ({ ...s, incidentTypes: [...s.incidentTypes].sort() }))
    .sort((a, b) => b.level - a.level || a.label.localeCompare(b.label, 'es'));
}

function overall(streets: readonly StreetStatus[]): FloodLevel {
  return streets.reduce<FloodLevel>((max, s) => (s.level > max ? s.level : max), 1);
}

function routesLine(routes: readonly AlternateRoute[] | undefined, max: number): string {
  if (!routes || routes.length === 0) return '';
  return routes
    .slice(0, max)
    .map((r) => `${r.label}: ${r.description}${r.profile ? ` (${r.profile})` : ''}`)
    .join('; ');
}

/** Mensaje breve para SMS o WhatsApp. */
export function buildSmsAlert(input: BulletinInput): Bulletin {
  const streets = summarizeStreets(input.reports);
  const affected = streets.filter((s) => s.level >= 2);
  const area = input.areaName ?? 'Chiclayo';
  const when = formatLimaDateTime(input.generatedAt);
  const level = overall(streets);
  const parts: string[] = [`COER ${area} ${when}.`];

  if (affected.length === 0) {
    parts.push('Sin vías afectadas confirmadas por el COER. Siga atento a nuevos avisos.');
  } else {
    const head = level === 3 ? 'ALERTA' : 'PRECAUCIÓN';
    const list = affected.map((s) => `${s.label}: ${LEVEL_SHORT[s.level]}`).join('; ');
    parts.push(`${head}. ${list}.`);
    const advice = new Set(affected.flatMap((s) => s.incidentTypes.map((t) => TYPE_ADVICE[t])));
    parts.push([...advice].join(' '));
    const routes = routesLine(input.alternateRoutes, 2);
    if (routes) parts.push(`Rutas alternas: ${routes}.`);
  }
  parts.push('Emergencias 116 / 105. Niveles estimados.');

  return {
    channel: 'SMS_WHATSAPP',
    text: parts.join(' '),
    overallLevel: level,
    streets,
    generatedAtLabel: when,
    confirmedCount: input.reports.filter((r) => r.triageStatus === 'CONFIRMADO').length,
  };
}

/** Comunicado formal del COER. */
export function buildCoerBulletin(input: BulletinInput): Bulletin {
  const streets = summarizeStreets(input.reports);
  const area = input.areaName ?? 'Chiclayo';
  const when = formatLimaDateTime(input.generatedAt);
  const level = overall(streets);
  const confirmed = input.reports.filter((r) => r.triageStatus === 'CONFIRMADO').length;
  const number = input.bulletinNumber ? ` N.° ${input.bulletinNumber}` : '';

  const lines: string[] = [
    `COMUNICADO COER ${area.toUpperCase()}${number}`,
    `Fecha y hora: ${when} (hora de Lima)`,
    `Situación general: ${LEVEL_TEXT[level]}.`,
    `Reportes ciudadanos confirmados por el COER: ${confirmed}.`,
    '',
    'Vías afectadas:',
  ];

  if (streets.length === 0) {
    lines.push('- No hay vías afectadas confirmadas.');
  } else {
    for (const s of streets) {
      const types = s.incidentTypes.map((t) => INCIDENT_TYPE_LABELS[t].toLowerCase()).join(', ');
      lines.push(`- ${s.label}: ${LEVEL_TEXT[s.level]}. Incidentes: ${types}. Tramos viales afectados estimados: ${s.edgeCount}.`);
    }
  }

  const routes = input.alternateRoutes ?? [];
  if (routes.length > 0) {
    lines.push('', 'Rutas alternas recomendadas:');
    for (const r of routes) lines.push(`- ${r.label}: ${r.description}${r.profile ? ` (${r.profile})` : ''}.`);
  }

  const advice = new Set(streets.filter((s) => s.level >= 2).flatMap((s) => s.incidentTypes.map((t) => TYPE_ADVICE[t])));
  lines.push('', 'Recomendaciones:');
  if (advice.size === 0) lines.push('- Mantenerse informado por los canales oficiales.');
  for (const a of advice) lines.push(`- ${a}`);
  lines.push(
    '- Emergencias: Bomberos 116, Policía 105, SAMU 106.',
    '',
    'Los niveles son estimaciones operativas basadas en reportes ciudadanos validados y simulación; no son mediciones exactas.',
  );

  return { channel: 'COMUNICADO_COER', text: lines.join('\n'), overallLevel: level, streets, generatedAtLabel: when, confirmedCount: confirmed };
}

export function buildBulletin(channel: AlertChannel, input: BulletinInput): Bulletin {
  return channel === 'SMS_WHATSAPP' ? buildSmsAlert(input) : buildCoerBulletin(input);
}

const ALLOWED_RANGE = /(?:\d+\s*[–-]\s*\d+|>\s*\d+)\s*cm\s+estimado/gi;
const ANY_CENTIMETERS = /\d+(?:[.,]\d+)?\s*(?:cm|cent[ií]metros?)(?![a-z])/i;

/** true si el texto contiene centímetros fuera de los rangos estimados oficiales. */
export function containsExactCentimeters(text: string): boolean {
  return ANY_CENTIMETERS.test(text.replace(ALLOWED_RANGE, ''));
}

/** Resumen ejecutivo determinista (respaldo inmediato). */
export function buildExecutiveSummaryTemplate(input: BulletinInput): string {
  const streets = summarizeStreets(input.reports);
  const level = overall(streets);
  const critical = streets.filter((s) => s.level === 3).map((s) => s.label);
  const moderate = streets.filter((s) => s.level === 2).map((s) => s.label);
  const when = formatLimaDateTime(input.generatedAt);
  const parts = [`Resumen ejecutivo COER ${input.areaName ?? 'Chiclayo'} al ${when}: situación general ${LEVEL_SHORT[level]}.`];
  if (critical.length > 0) parts.push(`Vías bloqueadas (Nivel 3, >30 cm estimado): ${critical.join(', ')}.`);
  if (moderate.length > 0) parts.push(`Vías con anegamiento moderado (Nivel 2, 15–30 cm estimado): ${moderate.join(', ')}.`);
  if (critical.length === 0 && moderate.length === 0) parts.push('No hay vías afectadas confirmadas.');
  const routes = routesLine(input.alternateRoutes, 3);
  if (routes) parts.push(`Rutas alternas disponibles: ${routes}.`);
  parts.push('Cifras estimadas.');
  return parts.join(' ');
}

/** Prompt para Bedrock. Solo usa los hechos de la plantilla, así el modelo no inventa datos. */
export function buildExecutiveSummaryPrompt(input: BulletinInput): string {
  return [
    'Redacta un resumen ejecutivo de máximo 90 palabras, en español, para autoridades del COER de Chiclayo.',
    'Usa SOLO estos hechos. No inventes cifras. Nunca escribas centímetros exactos; usa solo "Nivel 2 (15–30 cm estimado)" o "Nivel 3 (>30 cm estimado)".',
    '',
    buildExecutiveSummaryTemplate(input),
  ].join('\n');
}

export interface ExecutiveSummaryOptions {
  /**
   * Conector a Bedrock (us.amazon.nova-lite-v1:0) vía un endpoint de servidor.
   * Sin él se usa la plantilla. STUB: en esta fase no existe ese endpoint.
   */
  invoke?: (prompt: string, modelId: string) => Promise<string>;
  timeoutMs?: number;
}

export interface ExecutiveSummary {
  text: string;
  source: 'AI_BEDROCK' | 'PLANTILLA_LOCAL';
}

/** Resumen con Bedrock si hay conector y responde bien; si no, plantilla inmediata. Nunca rechaza. */
export async function generateExecutiveSummary(input: BulletinInput, options: ExecutiveSummaryOptions = {}): Promise<ExecutiveSummary> {
  const fallback: ExecutiveSummary = { text: buildExecutiveSummaryTemplate(input), source: 'PLANTILLA_LOCAL' };
  const { invoke } = options;
  if (!invoke) return fallback;
  const timeoutMs = options.timeoutMs ?? 8_000;
  try {
    const text = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      invoke(buildExecutiveSummaryPrompt(input), EXECUTIVE_SUMMARY_MODEL_ID).then(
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
    const clean = text.trim();
    if (clean === '' || containsExactCentimeters(clean)) return fallback;
    return { text: clean, source: 'AI_BEDROCK' };
  } catch {
    return fallback;
  }
}
