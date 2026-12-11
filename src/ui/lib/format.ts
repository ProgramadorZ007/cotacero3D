import type { FloodLevel } from '../../types/domain';

/** `12 → "+12 h"`. */
export function formatHours(h: number): string {
  return `+${h} h`;
}

/** Entero en [0, 100]. Devuelve 0 si `max <= 0` o las entradas no son finitas. */
export function toPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  const pct = Math.round((value / max) * 100);
  return Math.min(100, Math.max(0, pct));
}

/** `"+n"`, `"−n"` (U+2212) o `"0"`. */
export function formatDelta(before: number, after: number): string {
  const diff = after - before;
  if (diff === 0) return '0';
  return `${diff > 0 ? '+' : '\u2212'}${Math.abs(diff)}`;
}

export type Gender = 'm' | 'f';

/** Texto con la etiqueta "estimado" (m) o "estimada" (f). */
export function estimatedLabel(
  value: number | string,
  unit: string,
  gender: Gender = 'm',
): string {
  const suffix = gender === 'f' ? 'estimada' : 'estimado';
  const base = unit ? `${value} ${unit}` : `${value}`;
  return `${base} ${suffix}`;
}

/** Recorta el ranking a los primeros K elementos (K negativo o no finito → 0). */
export function sortedPumpsLimit<T>(pumps: readonly T[], k: number): T[] {
  const limit = Number.isFinite(k) ? Math.max(0, Math.floor(k)) : 0;
  return pumps.slice(0, limit);
}

/** Etiqueta del nivel reportado en un incidente, siempre con "percepción ciudadana". */
export function incidentLevelLabel(level: FloodLevel): string {
  return `Nivel ${level} (percepción ciudadana)`;
}
