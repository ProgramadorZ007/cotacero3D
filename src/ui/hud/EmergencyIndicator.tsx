import { Siren } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { levelPresentation } from '../lib/levels'
import { useSnapshot } from '../state/ViewerProvider'

/** Muestra el nivel operativo más alto del snapshot con color y texto (Req. 5.2, 5.4, 10.7). */
export function EmergencyIndicator() {
  const { maxLevel } = useSnapshot()
  const presentation = levelPresentation(maxLevel)

  return (
    <div
      role="status"
      aria-label={`Estado de emergencia: ${presentation.label}`}
      data-level={maxLevel}
      className={twMerge(
        'flex items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-900/80 px-3 py-1.5 text-sm font-semibold',
        presentation.tailwindClass,
        maxLevel === 3 && 'animate-pulse motion-reduce:animate-none',
      )}
    >
      <Siren aria-hidden="true" className="h-4 w-4" />
      <span>{presentation.label}</span>
    </div>
  )
}
