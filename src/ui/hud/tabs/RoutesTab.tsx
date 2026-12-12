import { Route } from "lucide-react";
import { useSnapshot } from "../../state/ViewerProvider";
import { estimatedLabel } from "../../lib/format";
import { levelPresentation } from "../../lib/levels";
import { EmptyState } from "./EmptyState";

/** Color_Ruta_Activa. */
export const ACTIVE_ROUTE_COLOR = "#06B6D4";

function formatDistance(meters: number): string {
  if (meters >= 1000)
    return `${(meters / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })} km`;
  return `${Math.round(meters).toLocaleString("es-PE")} m`;
}

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} min`;
}

/** Pestaña "Rutas" (Req. 8.5). */
export function RoutesTab() {
  const { ambulanceRoute, ambulanceDestinationName } = useSnapshot();
  if (ambulanceRoute === null) return <EmptyState />;

  const level = levelPresentation(ambulanceRoute.maxLevel);

  return (
    <section
      aria-label="Ruta de ambulancia"
      className="flex flex-col gap-2 rounded-lg border border-slate-700 bg-slate-800/80 p-3"
      style={{ borderLeftColor: ACTIVE_ROUTE_COLOR, borderLeftWidth: 4 }}
    >
      <h3
        className="flex items-center gap-2 text-sm font-semibold"
        style={{ color: ACTIVE_ROUTE_COLOR }}
      >
        <Route aria-hidden="true" className="size-4" />
        Ruta de ambulancia
      </h3>
      {!ambulanceRoute.found && (
        <p className="text-xs text-red-500">
          No se halló una ruta que evite vías de Nivel 3.
        </p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-300">
        {ambulanceDestinationName !== undefined &&
          ambulanceDestinationName !== "" && (
            <>
              <dt>Destino</dt>
              <dd className="text-right font-semibold text-slate-100">
                {ambulanceDestinationName}
              </dd>
            </>
          )}
        <dt>Distancia</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {estimatedLabel(formatDistance(ambulanceRoute.distanceM), "", "f")}
        </dd>
        <dt>Tiempo estimado</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {formatDuration(ambulanceRoute.estimatedTimeS)}
        </dd>
        <dt>Nivel máximo estimado</dt>
        <dd
          className="text-right font-semibold"
          style={{ color: level.colorHex }}
        >
          {level.label}
        </dd>
      </dl>
    </section>
  );
}
