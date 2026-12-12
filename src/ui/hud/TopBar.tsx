import { Cpu, DatabaseZap, Loader2, TriangleAlert } from "lucide-react";
import { useViewer } from "../state/ViewerProvider";
import { EmergencyIndicator } from "./EmergencyIndicator";
import { FloatingPanel } from "./FloatingPanel";
import { ViewSwitch } from "./ViewSwitch";

/** Barra superior del HUD (Req. 5.1, 5.8, 2.3, 3.5, 1.3, 8.3, 11.1, 11.2). */
export function TopBar() {
  const { basemapError, buildingsError, phase, notice, computing } =
    useViewer();

  return (
    <FloatingPanel className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-slate-100">
      <h1 className="text-lg font-bold tracking-tight">CotaCero Chiclayo</h1>
      <EmergencyIndicator />
      {phase === "motor" && (
        <span className="flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-medium text-cyan-300">
          <Cpu aria-hidden="true" className="h-3.5 w-3.5" />
          Motor: datos estimados
        </span>
      )}
      {phase === "respaldo" && (
        <span className="flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-400">
          <DatabaseZap aria-hidden="true" className="h-3.5 w-3.5" />
          Datos simulados (respaldo)
        </span>
      )}
      {phase === "cargando" && (
        <span
          role="status"
          className="flex items-center gap-1.5 text-xs text-slate-300 tabular-nums"
        >
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
          Cargando datos del motor…
        </span>
      )}
      {computing && (
        <span
          role="status"
          className="flex items-center gap-1.5 text-xs text-cyan-300 tabular-nums"
        >
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
          Calculando…
        </span>
      )}
      <div className="ml-auto">
        <ViewSwitch />
      </div>
      {notice && (
        <p className="flex w-full items-center gap-2 text-sm text-amber-400">
          <TriangleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
          {notice}
        </p>
      )}
      {(basemapError || buildingsError) && (
        <ul
          role="alert"
          className="flex w-full flex-col gap-1 text-sm text-amber-400"
        >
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
  );
}
