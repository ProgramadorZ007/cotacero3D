import { AlertDispatcher } from '../../../features/alertas/AlertDispatcher'
import type { AlternateRoute } from '../../../features/alertas/alertTemplates'
import { formatMinutes } from '../../lib/format'
import { useSnapshot, useViewer } from '../../state/ViewerProvider'

/** Pestaña "Alertas" del Operador: boletín determinista con los reportes confirmados y la ruta segura. */
export function AlertsTab() {
  const { tacticalRoute } = useSnapshot()
  const { state } = useViewer()
  const routes: AlternateRoute[] =
    tacticalRoute?.found && tacticalRoute.directBlocked
      ? [
          {
            label: 'Ruta segura',
            description: `${state.origin.label} → ${state.destination.label}${
              tacticalRoute.timeMin !== null ? `, ${formatMinutes(tacticalRoute.timeMin)} estimados` : ''
            }`,
          },
        ]
      : []
  return <AlertDispatcher embedded alternateRoutes={routes} />
}
