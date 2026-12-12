/**
 * Tokens visuales de ui-design.md. Clases completas y estáticas para que Tailwind las detecte.
 */
import type { FloodLevel } from '../../types/domain';
import type { SuggestionSource, Urgency } from './types';

export const PANEL_CLASS =
  'bg-slate-950/85 backdrop-blur-md border border-slate-800/80 shadow-2xl rounded-xl text-slate-200';

export const FIELD_CLASS =
  'w-full min-h-11 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-cyan-500 focus:border-[#06B6D4] focus:outline-none focus:ring-1 focus:ring-[#06B6D4]';

export const BUTTON_PRIMARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#06B6D4]/60 bg-[#06B6D4]/15 px-3 py-2 text-sm font-medium text-[#67E8F9] hover:bg-[#06B6D4]/25 disabled:cursor-not-allowed disabled:opacity-40';

export const BUTTON_GHOST =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';

export interface LevelStyle {
  label: string;
  name: string;
  range: string;
  badge: string;
  dot: string;
  ring: string;
}

export const LEVEL_STYLES: Readonly<Record<FloodLevel, LevelStyle>> = {
  1: {
    label: 'Nivel 1',
    name: 'Verde · normal',
    range: 'tránsito normal',
    badge: 'border-[#10B981]/50 bg-[#10B981]/15 text-[#6EE7B7]',
    dot: 'bg-[#10B981]',
    ring: 'ring-[#10B981]',
  },
  2: {
    label: 'Nivel 2',
    name: 'Ámbar · moderado',
    range: '15–30 cm estimado',
    badge: 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FCD34D]',
    dot: 'bg-[#F59E0B]',
    ring: 'ring-[#F59E0B]',
  },
  3: {
    label: 'Nivel 3',
    name: 'Rojo · crítico',
    range: '>30 cm estimado, vía bloqueada',
    badge: 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#FCA5A5]',
    dot: 'bg-[#EF4444]',
    ring: 'ring-[#EF4444]',
  },
};

export const SOURCE_LABELS: Readonly<Record<SuggestionSource, string>> = {
  AI_BEDROCK: 'IA Bedrock',
  FALLBACK_LOCAL: 'Respaldo local',
};

export const URGENCY_LABELS: Readonly<Record<Urgency, string>> = {
  BAJA: 'Urgencia baja',
  MEDIA: 'Urgencia media',
  ALTA: 'Urgencia alta',
};

export function formatCoords(position: readonly [number, number]): string {
  return `${position[1].toFixed(5)}, ${position[0].toFixed(5)}`;
}

export function formatConfidence(confidence: number): string {
  return `${Math.round(confidence * 100)} % estimado`;
}
