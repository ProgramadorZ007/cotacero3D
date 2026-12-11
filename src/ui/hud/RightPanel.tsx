import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Route, Droplets, Siren, Bell, type LucideIcon } from "lucide-react";
import { twMerge } from "tailwind-merge";
import type { TabId } from "../../data/simulated/types";
import { visibleTabs } from "../state/viewerState";
import { useSnapshot, useViewer } from "../state/ViewerProvider";
import { ComparisonCard } from "./ComparisonCard";
import { FloatingPanel } from "./FloatingPanel";
import { PanelErrorBoundary } from "./PanelErrorBoundary";
import { AlertsTab } from "./tabs/AlertsTab";
import { IncidentsTab } from "./tabs/IncidentsTab";
import { PumpsTab } from "./tabs/PumpsTab";
import { RoutesTab } from "./tabs/RoutesTab";

interface TabDef {
  label: string;
  Icon: LucideIcon;
  content: () => ReactNode;
}

const TAB_DEFS: Readonly<Record<TabId, TabDef>> = {
  rutas: { label: "Rutas", Icon: Route, content: () => <RoutesTab /> },
  motobombas: {
    label: "Motobombas",
    Icon: Droplets,
    content: () => <PumpsTab />,
  },
  incidentes: {
    label: "Incidentes",
    Icon: Siren,
    content: () => <IncidentsTab />,
  },
  alertas: { label: "Alertas", Icon: Bell, content: () => <AlertsTab /> },
};

/** Panel derecho: pestañas operativas y tarjetas comparativas (Req. 6.1, 6.3, 8.x, 9.1). */
export function RightPanel() {
  const { state, dispatch } = useViewer();
  const { indicators } = useSnapshot();
  const baseId = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabs = visibleTabs(state.view);

  const tabDomId = (tab: TabId) => `${baseId}-tab-${tab}`;
  const panelDomId = `${baseId}-panel`;

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (e.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    const target = tabs[next];
    if (target === undefined) return;
    dispatch({ type: "setTab", tab: target });
    refs.current[next]?.focus();
  };

  const active = TAB_DEFS[state.tab];

  return (
    <FloatingPanel
      role="region"
      aria-label="Panel de operaciones"
      className="flex max-h-full w-96 flex-col gap-3 p-3"
    >
      <div
        role="tablist"
        aria-label="Módulos operativos"
        className="flex gap-1"
      >
        {tabs.map((tab, index) => {
          const { label, Icon } = TAB_DEFS[tab];
          const selected = tab === state.tab;
          return (
            <button
              key={tab}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={tabDomId(tab)}
              aria-selected={selected}
              aria-controls={panelDomId}
              tabIndex={selected ? 0 : -1}
              onClick={() => dispatch({ type: "setTab", tab })}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={twMerge(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500",
                selected
                  ? "border-cyan-500 bg-slate-800 text-cyan-500"
                  : "border-transparent text-slate-300 hover:bg-slate-800/60",
              )}
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={panelDomId}
        aria-labelledby={tabDomId(state.tab)}
        className={twMerge(
          "min-h-0 overflow-y-auto overscroll-contain",
          state.tab === "incidentes" || state.tab === "alertas"
            ? "max-h-[min(34rem,60vh)]"
            : "max-h-64",
        )}
      >
        <PanelErrorBoundary
          key={`${state.view}-${state.tab}`}
          name={active.label}
        >
          {active.content()}
        </PanelErrorBoundary>
      </div>

      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain">
        {indicators.map((indicator) => (
          <ComparisonCard key={indicator.id} indicator={indicator} />
        ))}
      </div>
    </FloatingPanel>
  );
}
