import type { FloodLevel } from '../../types/domain';

/** Presentación visual y textual de un nivel operativo. */
export interface LevelPresentation {
  label: string;
  colorHex: string;
  tailwindClass: string;
  description: string;
}

/** Cyan de hospitales (identificación de edificios críticos). */
export const HOSPITAL_COLOR_HEX = '#06B6D4';

/** Slate oscuro de edificios comunes; distinto del cyan de hospitales. */
export const COMMON_BUILDING_COLOR_HEX = '#1E293B';

const PRESENTATION: Readonly<Record<FloodLevel, LevelPresentation>> = {
  1: {
    label: 'Nivel 1',
    colorHex: '#10B981',
    tailwindClass: 'text-emerald-500',
    description: 'Transitable, sin anegamiento relevante',
  },
  2: {
    label: 'Nivel 2',
    colorHex: '#F59E0B',
    tailwindClass: 'text-amber-500',
    description: 'estimado 15 a 30 cm',
  },
  3: {
    label: 'Nivel 3',
    colorHex: '#EF4444',
    tailwindClass: 'text-red-500',
    description: 'mayor a 30 cm',
  },
};

/** Devuelve la presentación (etiqueta, color y descripción) de un nivel operativo. */
export function levelPresentation(level: FloodLevel): LevelPresentation {
  return PRESENTATION[level];
}
