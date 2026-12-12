import { Droplets } from "lucide-react";
import { useSnapshot, useViewer } from "../../state/ViewerProvider";
import { sortedPumpsLimit } from "../../lib/format";
import { EmptyState } from "./EmptyState";

const PUMP_COLOR = "#06B6D4";

/** Pestaña "Motobombas": ranking limitado a K (Req. 8.6). */
export function PumpsTab() {
  const { pumps } = useSnapshot();
  const { state } = useViewer();
  const ranking = sortedPumpsLimit(pumps, state.k);
  const showShortfall = state.k > 0 && pumps.length < state.k;
  const note = showShortfall ? (
    <p role="note" className="text-xs tabular-nums text-amber-500">
      Solo {pumps.length} de {state.k} motobombas aportan mejora estimada
    </p>
  ) : null;
  if (ranking.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <EmptyState />
        {note}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {note}
      <ol aria-label="Ranking de motobombas" className="flex flex-col gap-2">
        {ranking.map((pump, index) => (
          <li
            key={pump.id}
            className="flex items-start gap-3 rounded-lg border border-slate-700 bg-slate-800/80 p-3"
          >
            <span className="text-sm font-semibold tabular-nums text-slate-100">
              #{index + 1}
            </span>
            <div className="flex flex-1 flex-col gap-1 text-xs text-slate-300">
              <span
                className="flex items-center gap-2 text-sm font-semibold"
                style={{ color: pump.active ? PUMP_COLOR : undefined }}
              >
                <Droplets aria-hidden="true" className="size-4" />
                Motobomba {pump.id}
              </span>
              <span className="tabular-nums">
                Radio de influencia estimado: {pump.radiusM} m
              </span>
              <span className="tabular-nums">
                Reducción de nivel estimada: {pump.expectedLevelReduction}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
