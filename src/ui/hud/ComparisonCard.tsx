import type { ComparisonIndicator } from '../../data/simulated/types';
import {
  estimatedLabel,
  formatDelta,
  toPercent,
  type Gender,
} from '../lib/format';

export const BEFORE_COLOR = '#EF4444';
export const AFTER_COLOR = '#10B981';

const TITLES: Record<ComparisonIndicator['id'], string> = {
  'poblacion-conectada': 'Población conectada',
  'hospitales-accesibles': 'Hospitales con acceso viable',
  'vias-nivel-3': 'Vías en Nivel 3',
};

const GENDERS: Record<ComparisonIndicator['id'], Gender> = {
  'poblacion-conectada': 'f',
  'hospitales-accesibles': 'm',
  'vias-nivel-3': 'f',
};

export interface ComparisonCardProps {
  indicator: ComparisonIndicator;
}

interface BarProps {
  label: string;
  value: number;
  max: number;
  unit: string;
  gender: Gender;
  color: string;
  title: string;
}

function Bar({ label, value, max, unit, gender, color, title }: BarProps) {
  const pct = toPercent(value, max);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between text-xs text-slate-300">
        <span>{label}</span>
        <span className="tabular-nums">
          {estimatedLabel(value.toLocaleString('es-PE'), unit, gender)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700">
        <div
          role="progressbar"
          aria-label={`${title}: ${label}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${pct} %`}
          className="h-full rounded-full"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function ComparisonCard({ indicator }: ComparisonCardProps) {
  const { id, before, after, max, unit } = indicator;
  const title = TITLES[id];
  const gender = GENDERS[id];
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-lg border border-slate-700 bg-slate-800/80 p-3"
    >
      <header className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
        <span
          className="text-sm font-semibold tabular-nums text-slate-100"
          data-testid={`delta-${id}`}
        >
          {formatDelta(before, after)} {unit} ({gender === 'f' ? 'estimada' : 'estimado'})
        </span>
      </header>
      <Bar
        label="Antes"
        value={before}
        max={max}
        unit={unit}
        gender={gender}
        color={BEFORE_COLOR}
        title={title}
      />
      <Bar
        label="Después"
        value={after}
        max={max}
        unit={unit}
        gender={gender}
        color={AFTER_COLOR}
        title={title}
      />
    </section>
  );
}

export default ComparisonCard;
