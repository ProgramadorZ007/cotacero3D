import { ShieldCheck } from "lucide-react";
import { FIXTURE_EDGES } from "../../../data/simulated/fixtures";
import { CitizenReportForm } from "../../../features/triaje/CitizenReportForm";
import { OperatorTriageQueue } from "../../../features/triaje/OperatorTriageQueue";
import {
  effectiveLevel,
  useTriajeStore,
} from "../../../features/triaje/triajeStore";
import { INCIDENT_TYPE_LABELS } from "../../../features/triaje/types";
import { LevelBadge } from "../../../features/triaje/ui";
import { useViewer } from "../../state/ViewerProvider";

function formatReportTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Reportes ya verificados por el operador, visibles para el ciudadano. */
function VerifiedReports() {
  const { confirmed } = useTriajeStore();
  return (
    <section aria-label="Reportes verificados" className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
        <ShieldCheck className="size-3.5" aria-hidden="true" /> Reportes
        verificados
      </h3>
      {confirmed.length === 0 ? (
        <p className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
          Aún no hay reportes verificados por el COER.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {confirmed.map((report) => (
            <li
              key={report.id}
              className="flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-300"
            >
              <span className="flex items-center justify-between gap-2">
                <LevelBadge level={effectiveLevel(report)} compact />
                <time
                  dateTime={report.reportedAt}
                  className="tabular-nums text-slate-400"
                >
                  {formatReportTime(report.reportedAt)}
                </time>
              </span>
              <span className="truncate text-slate-100">
                {report.locationLabel ?? "Ubicación sin nombre"}
              </span>
              <span className="text-slate-400">
                {INCIDENT_TYPE_LABELS[report.incidentType]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Pestaña "Incidentes" (spec 02 Req. 8.7 + spec 03 R6/R7).
 * Ciudadano: formulario de reporte con foto y reportes verificados.
 * Operador: cola de triaje.
 */
export function IncidentsTab() {
  const { state, setReportBlockedEdgeIds } = useViewer();

  if (state.view === "ciudadano") {
    return (
      <div className="flex flex-col gap-3">
        <CitizenReportForm edges={FIXTURE_EDGES} />
        <VerifiedReports />
      </div>
    );
  }

  return (
    <OperatorTriageQueue
      edges={FIXTURE_EDGES}
      onReportsChanged={setReportBlockedEdgeIds}
    />
  );
}
