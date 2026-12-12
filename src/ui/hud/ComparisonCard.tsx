import { twMerge } from 'tailwind-merge'
import type { ComparisonIndicator } from '../../data/simulated/types'
import { formatCount, formatSignedDelta, toPercent } from '../lib/format'

export const BEFORE_COLOR = '#EF4444'
export const AFTER_COLOR = '#10B981'

interface IndicatorCopy {
  title: string
  /** Unidad con concordancia, en plural. */
  unit: string
  /** Si el indicador mejora cuando el valor baja (vías en Nivel 3). */
  lowerIsBetter: boolean
}

const COPY: Readonly<Record<ComparisonIndicator['id'], IndicatorCopy>> = {
  'poblacion-conectada': {
    title: 'Población con acceso a salud',
    unit: 'personas estimadas',
    lowerIsBetter: false,
  },
  'hospitales-accesibles': {
    title: 'Hospitales con acceso viable',
    unit: 'hospitales estimados',
    lowerIsBetter: false,
  },
  'vias-nivel-3': {
    title: 'Vías en Nivel 3',
    unit: 'vías estimadas',
    lowerIsBetter: true,
  },
}

export interface ComparisonCardProps {
  indicator: ComparisonIndicator
}

function Value({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-[11px] uppercase tracking-wider text-slate-400">{label}</span>
      <span className="text-xl font-semibold tabular-nums" style={{ color }}>
        {formatCount(value)}
      </span>
    </div>
  )
}

/** Antes (sin motobombas) frente a Después (con K), con el delta aparte. Cifras estimadas. */
export function ComparisonCard({ indicator }: ComparisonCardProps) {
  const { id, before, after, max } = indicator
  const copy = COPY[id]
  const diff = after - before
  const improved = copy.lowerIsBetter ? diff < 0 : diff > 0
  const worsened = copy.lowerIsBetter ? diff > 0 : diff < 0
  // La población es la cifra más modelada: su delta lleva "estimadas" explícito (+1,240 personas estimadas).
  const unitShort = id === 'poblacion-conectada' ? copy.unit : copy.unit.split(' ')[0]

  return (
    <section
      aria-label={copy.title}
      className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3"
    >
      <header className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">{copy.title}</h3>
        <span
          data-testid={`delta-${id}`}
          className={twMerge(
            'shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums',
            improved && 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
            worsened && 'border-red-500/50 bg-red-500/15 text-red-300',
            !improved && !worsened && 'border-slate-700 bg-slate-800 text-slate-300',
          )}
        >
          {formatSignedDelta(before, after)} {unitShort}
        </span>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <Value label="Antes" value={before} color={BEFORE_COLOR} />
        <Value label="Después" value={after} color={AFTER_COLOR} />
      </div>
      <div className="flex flex-col gap-1" aria-hidden="true">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full"
            style={{ width: `${toPercent(before, max)}%`, backgroundColor: BEFORE_COLOR }}
          />
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full"
            style={{ width: `${toPercent(after, max)}%`, backgroundColor: AFTER_COLOR }}
          />
        </div>
      </div>
      <p className="text-[11px] text-slate-500">
        {copy.unit} ·{' '}
        {copy.lowerIsBetter
          ? `de ${formatCount(max)} tramos de la red`
          : `de ${formatCount(max)} en condiciones normales`}
      </p>
    </section>
  )
}

export default ComparisonCard
