import { CitizenReportForm } from '../../../features/triaje/CitizenReportForm'
import { useViewer } from '../../state/ViewerProvider'

/** Pestaña "Reportar aniego" del Ciudadano. Tocar el mapa fija el punto del reporte. */
export function CitizenReportTab() {
  const { state, dispatch, network } = useViewer()
  const coords = state.reportPoint ? ([state.reportPoint[0], state.reportPoint[1]] as [number, number]) : null
  return (
    <CitizenReportForm
      embedded
      edges={network.edges}
      selectedCoords={coords}
      onClearCoords={() => dispatch({ type: 'clearReportPoint' })}
      onSubmitted={() => dispatch({ type: 'clearReportPoint' })}
    />
  )
}
