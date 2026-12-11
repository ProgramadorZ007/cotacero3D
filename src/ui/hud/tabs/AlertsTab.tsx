import { AlertDispatcher } from "../../../features/alertas/AlertDispatcher";
import { useSnapshot, useViewer } from "../../state/ViewerProvider";
import { levelPresentation } from "../../lib/levels";
import { EmptyState } from "./EmptyState";

/**
 * Pestaña "Alertas" (spec 02 Req. 8.8 + spec 03 R9).
 * Operador: generador de boletines con los reportes CONFIRMADOS del triaje.
 * Ciudadano: boletines vigentes del escenario simulado.
 */
export function AlertsTab() {
  const { state } = useViewer();
  const { bulletins } = useSnapshot();

  if (state.view === "operador") return <AlertDispatcher />;
  if (bulletins.length === 0) return <EmptyState />;

  return (
    <ul aria-label="Boletines de alerta" className="flex flex-col gap-2">
      {bulletins.map((bulletin) => {
        const level = levelPresentation(bulletin.level);
        return (
          <li
            key={bulletin.id}
            className="flex flex-col gap-1 rounded-lg border border-slate-700 bg-slate-800/80 p-3 text-xs text-slate-300"
          >
            <span
              className="text-sm font-semibold"
              style={{ color: level.colorHex }}
            >
              {level.label}
            </span>
            <span className="text-slate-100">
              Vía afectada: {bulletin.roadName}
            </span>
            <span>{bulletin.message}</span>
          </li>
        );
      })}
    </ul>
  );
}
