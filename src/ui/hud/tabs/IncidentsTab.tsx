import type { IncidentStatus } from '../../../types/domain'
import { useSnapshot } from '../../state/ViewerProvider'
import { incidentLevelLabel } from '../../lib/format'
import { levelPresentation } from '../../lib/levels'
import { EmptyState } from './EmptyState'

const STATUS_LABELS: Readonly<Record<IncidentStatus, string>> = {
  pendiente: 'Pendiente',
  verificado: 'Verificado',
  descartado: 'Descartado',
  resuelto: 'Resuelto',
}

function formatReportTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** Pestaña "Incidentes" (Req. 8.7, 12.4). */
export function IncidentsTab() {
  const { incidents } = useSnapshot()
  if (incidents.length === 0) return <EmptyState />

  return (
    <ul aria-label="Incidentes reportados" className="flex flex-col gap-2">
      {incidents.map((incident) => {
        const level = levelPresentation(incident.reportedLevel)
        return (
          <li
            key={incident.id}
            className="flex flex-col gap-1 rounded-lg border border-slate-700 bg-slate-800/80 p-3 text-xs text-slate-300"
          >
            <span className="text-sm font-semibold" style={{ color: level.colorHex }}>
              {incidentLevelLabel(incident.reportedLevel)}
            </span>
            {incident.description !== undefined && <span>{incident.description}</span>}
            <span className="flex justify-between">
              <span>Estado: {STATUS_LABELS[incident.status]}</span>
              <time dateTime={incident.reportedAt} className="tabular-nums">
                {formatReportTime(incident.reportedAt)}
              </time>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
