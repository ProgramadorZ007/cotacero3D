import { useRef, type KeyboardEvent } from "react";
import { Shield, Users } from "lucide-react";
import { twMerge } from "tailwind-merge";
import type { ViewMode } from "../../data/simulated/types";
import { useViewer } from "../state/ViewerProvider";

const OPTIONS: ReadonlyArray<{
  view: ViewMode;
  label: string;
  Icon: typeof Shield;
}> = [
  { view: "operador", label: "Vista Operador COER", Icon: Shield },
  { view: "ciudadano", label: "Vista Ciudadano", Icon: Users },
];

/** Conmutador de vista como `radiogroup` accesible (Req. 5.5, 5.6, 5.7). */
export function ViewSwitch() {
  const { state, dispatch } = useViewer();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = (index + 1) % OPTIONS.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      next = (index - 1 + OPTIONS.length) % OPTIONS.length;
    else return;
    event.preventDefault();
    dispatch({ type: "setView", view: OPTIONS[next].view });
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Conmutador de vista"
      className="flex gap-1 rounded-lg border border-slate-800/80 bg-slate-900/80 p-1"
    >
      {OPTIONS.map(({ view, label, Icon }, index) => {
        const selected = state.view === view;
        return (
          <button
            key={view}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => dispatch({ type: "setView", view })}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={twMerge(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-cyan-500",
              selected
                ? "bg-slate-700 text-slate-50"
                : "bg-transparent text-slate-300 hover:bg-slate-800",
            )}
          >
            <Icon aria-hidden="true" className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
