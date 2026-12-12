import { OperatorTriageQueue } from '../../../features/triaje/OperatorTriageQueue'
import { useViewer } from '../../state/ViewerProvider'

/**
 * Pestaña "Triaje" del Operador. Los bloqueos de los reportes confirmados en Nivel 3
 * se derivan del almacén de triaje en ViewerProvider (useReportBlockedEdges).
 */
export function TriageTab() {
  const { network } = useViewer()
  return <OperatorTriageQueue edges={network.edges} embedded />
}
