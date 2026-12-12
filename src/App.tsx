import { PanelErrorBoundary } from './ui/hud/PanelErrorBoundary'
import { SidePanel } from './ui/hud/SidePanel'
import { TimelineDock } from './ui/hud/TimelineDock'
import { TopBar } from './ui/hud/TopBar'
import { MapCanvas } from './ui/map/MapCanvas'
import { MapLegend } from './ui/map/MapLegend'
import { useEngineSession } from './ui/state/useEngineSession'
import { ViewerProvider, useViewer } from './ui/state/ViewerProvider'

/**
 * Shell por zonas fijas (sin paneles superpuestos):
 * - fila 1: barra superior (h-14);
 * - fila 2: columna del mapa (flex-1) + panel lateral (380 px en escritorio, panel inferior en móvil).
 * Dentro del mapa, una única fila inferior con leyenda y timeline, alineados con flex.
 */
function Shell() {
  const { state } = useViewer()
  return (
    <div className="grid h-dvh w-screen grid-rows-[3.5rem_minmax(0,1fr)] overflow-hidden bg-[#0b1220] text-slate-100">
      <PanelErrorBoundary name="Barra superior">
        <TopBar />
      </PanelErrorBoundary>
      <div className="flex min-h-0 min-w-0">
        <main className="relative min-w-0 flex-1" aria-label="Mapa 3D de Chiclayo">
          <MapCanvas />
          {/* Móvil: leyenda arriba a la izquierda para no chocar con el panel inferior. */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 md:hidden">
            <MapLegend />
          </div>
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 hidden items-end gap-3 md:flex">
            <div className="shrink-0">
              <MapLegend />
            </div>
            {state.view === 'operador' && (
              <div className="pointer-events-auto mx-auto min-w-0 max-w-[640px] flex-1">
                <PanelErrorBoundary name="Simulación">
                  <TimelineDock />
                </PanelErrorBoundary>
              </div>
            )}
          </div>
        </main>
        <SidePanel />
      </div>
    </div>
  )
}

function App() {
  const session = useEngineSession()
  return (
    <ViewerProvider session={session}>
      <Shell />
    </ViewerProvider>
  )
}

export default App
