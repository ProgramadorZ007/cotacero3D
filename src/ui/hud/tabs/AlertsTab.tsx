import { useSnapshot } from '../../state/ViewerProvider'
import { levelPresentation } from '../../lib/levels'
import { EmptyState } from './EmptyState'

/** Pestaña "Alertas" (Req. 8.8). */
export function AlertsTab() {
  const { bulletins } = useSnapshot()
  if (bulletins.length === 0) return <EmptyState />

  return (
    <ul aria-label="Boletines de alerta" className="flex flex-col gap-2">
      {bulletins.map((bulletin) => {
        const level = levelPresentation(bulletin.level)
        return (
          <li
            key={bulletin.id}
            className="flex flex-col gap-1 rounded-lg border border-slate-700 bg-slate-800/80 p-3 text-xs text-slate-300"
          >
            <span className="text-sm font-semibold" style={{ color: level.colorHex }}>
              {level.label}
            </span>
            <span className="text-slate-100">Vía afectada: {bulletin.roadName}</span>
            <span>{bulletin.message}</span>
          </li>
        )
      })}
    </ul>
  )
}
