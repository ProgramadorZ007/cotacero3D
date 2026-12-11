import { TriangleAlert } from 'lucide-react'
import { useViewer } from '../state/ViewerProvider'
import { EmergencyIndicator } from './EmergencyIndicator'
import { FloatingPanel } from './FloatingPanel'
import { ViewSwitch } from './ViewSwitch'

/** Barra superior del HUD (Req. 5.1, 5.8, 2.3, 3.5). */
export function TopBar() {
  const { basemapError, buildingsError } = useViewer()

  return (
    <FloatingPanel className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-slate-100">
      <h1 className="text-lg font-bold tracking-tight">CotaCero Chiclayo</h1>
      <EmergencyIndicator />
      <div className="ml-auto">
        <ViewSwitch />
      </div>
      {(basemapError || buildingsError) && (
        <ul role="alert" className="flex w-full flex-col gap-1 text-sm text-amber-400">
          {basemapError && (
            <li className="flex items-center gap-2">
              <TriangleAlert aria-hidden="true" className="h-4 w-4" />
              No se pudo cargar el mapa base
            </li>
          )}
          {buildingsError && (
            <li className="flex items-center gap-2">
              <TriangleAlert aria-hidden="true" className="h-4 w-4" />
              No se pudo cargar el GeoJSON de edificios
            </li>
          )}
        </ul>
      )}
    </FloatingPanel>
  )
}
