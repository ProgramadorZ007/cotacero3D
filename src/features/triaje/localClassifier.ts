/**
 * Clasificador heurístico local (respaldo cuando Bedrock no está disponible).
 * Puro y determinista: lo usa el navegador y también la Lambda clasificar-foto.
 * No importar React, DOM ni SDKs aquí.
 */
import type { FloodLevel } from '../../types/domain';
import type { ClassificationInput, TriageSuggestion, Urgency } from './types';

interface KeywordRule {
  words: readonly string[];
  /** Ajuste de severidad (se limita a 1–3). */
  severityDelta: number;
  /** Urgencia mínima que impone la regla. */
  minUrgency?: Urgency;
  reason: string;
}

const CRITICAL_WATER: KeywordRule = {
  words: ['rodilla', 'cintura', 'pecho', 'atrapad', 'arrastr', 'ingresa a las casas', 'dentro de casas', 'viviendas', 'no pasa', 'no se puede pasar', 'desborde', 'colapso', 'corriente fuerte', 'auto varado', 'carro varado', 'vehiculo varado'],
  severityDelta: 1,
  minUrgency: 'ALTA',
  reason: 'la descripción indica agua profunda o paso imposible',
};

const LIGHT_WATER: KeywordRule = {
  words: ['charco', 'leve', 'poca agua', 'bajando', 'ya bajo', 'tobillo', 'solo la vereda'],
  severityDelta: -1,
  reason: 'la descripción indica acumulación leve',
};

const ELECTRIC_IN_WATER: KeywordRule = {
  words: ['agua', 'aniego', 'charco', 'chispa', 'chispea', 'electrocut', 'en el agua', 'mojado'],
  severityDelta: 1,
  minUrgency: 'ALTA',
  reason: 'hay riesgo eléctrico con agua cerca',
};

const SENSITIVE_SITE: KeywordRule = {
  words: ['hospital', 'emergencia', 'ambulancia', 'clinica', 'posta', 'colegio', 'escuela', 'ninos', 'adultos mayores', 'bomberos'],
  severityDelta: 0,
  minUrgency: 'ALTA',
  reason: 'afecta un servicio esencial o población vulnerable',
};

const BASE: Readonly<Record<ClassificationInput['incidentType'], { severity: FloodLevel; urgency: Urgency; reason: string; rules: readonly KeywordRule[] }>> = {
  aniego_no_registrado: {
    severity: 2,
    urgency: 'MEDIA',
    reason: 'Aniego reportado por ciudadano',
    rules: [CRITICAL_WATER, LIGHT_WATER, SENSITIVE_SITE],
  },
  via_puente_bloqueado: {
    severity: 3,
    urgency: 'ALTA',
    reason: 'Vía o puente reportado como bloqueado',
    rules: [SENSITIVE_SITE],
  },
  poste_cable_caido: {
    severity: 2,
    urgency: 'ALTA',
    reason: 'Poste o cable caído con riesgo para peatones y vehículos',
    rules: [ELECTRIC_IN_WATER, SENSITIVE_SITE],
  },
};

const LEVEL_TEXT: Readonly<Record<FloodLevel, string>> = {
  1: 'Nivel 1 estimado (tránsito normal)',
  2: 'Nivel 2 estimado (15–30 cm estimado)',
  3: 'Nivel 3 estimado (>30 cm estimado, vía bloqueada)',
};

export const LOCAL_CONFIDENCE_BASE = 0.4;
export const LOCAL_CONFIDENCE_MAX = 0.65;

/** Minúsculas y sin tildes para comparar palabras clave. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function clampLevel(value: number): FloodLevel {
  if (value <= 1) return 1;
  if (value >= 3) return 3;
  return 2;
}

const URGENCY_ORDER: readonly Urgency[] = ['BAJA', 'MEDIA', 'ALTA'];

function maxUrgency(a: Urgency, b: Urgency): Urgency {
  return URGENCY_ORDER.indexOf(a) >= URGENCY_ORDER.indexOf(b) ? a : b;
}

/**
 * Sugiere severidad 1–3, urgencia y una justificación breve.
 * Siempre devuelve source FALLBACK_LOCAL y status SUGERIDO.
 */
export function classifyLocally(input: ClassificationInput, now: Date = new Date()): TriageSuggestion {
  const base = BASE[input.incidentType];
  const text = normalizeText(`${input.description ?? ''} ${input.locationLabel ?? ''}`);
  let severity: number = base.severity;
  let urgency: Urgency = base.urgency;
  const reasons: string[] = [];

  for (const rule of base.rules) {
    if (rule.words.some((w) => text.includes(w))) {
      severity += rule.severityDelta;
      if (rule.minUrgency) urgency = maxUrgency(urgency, rule.minUrgency);
      reasons.push(rule.reason);
    }
  }

  const level = clampLevel(severity);
  if (level === 3) urgency = maxUrgency(urgency, 'ALTA');
  if (level === 1 && reasons.length > 0 && urgency === 'MEDIA') urgency = 'BAJA';

  const confidence = Math.min(LOCAL_CONFIDENCE_MAX, LOCAL_CONFIDENCE_BASE + 0.1 * reasons.length);
  const detail = reasons.length > 0 ? `; ${reasons.join('; ')}` : '';

  return {
    severity: level,
    urgency,
    confidence: Math.round(confidence * 100) / 100,
    justification: `${base.reason}${detail}. ${LEVEL_TEXT[level]}. Sugerencia heurística local, requiere validación del operador.`,
    source: 'FALLBACK_LOCAL',
    suggestedType: input.incidentType,
    status: 'SUGERIDO',
    suggestedAt: now.toISOString(),
  };
}
