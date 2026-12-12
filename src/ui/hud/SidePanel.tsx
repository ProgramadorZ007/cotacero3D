import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Bell, ChevronDown, ChevronUp, ClipboardCheck, Droplets, Map as MapIcon, Megaphone, Route, type LucideIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { TabId } from '../../data/simulated/types'
import { useTriajeStore } from '../../features/triaje/triajeStore'
import { visibleTabs } from '../state/viewerState'
import { useViewer } from '../state/ViewerProvider'
import { PanelErrorBoundary } from './PanelErrorBoundary'
import { TimelineDock } from './TimelineDock'
import { AlertsTab } from './tabs/AlertsTab'
import { CitizenMapTab } from './tabs/CitizenMapTab'
import { CitizenReportTab } from './tabs/CitizenReportTab'
import { PumpsTab } from './tabs/PumpsTab'
import { RoutesTab } from './tabs/RoutesTab'
import { TriageTab } from './tabs/TriageTab'

interface TabDef {
  label: string
  Icon: LucideIcon
  content: () => ReactNode
}

const TAB_DEFS: Readonly<Record<TabId, TabDef>> = {
  motobombas: { label: 'Motobombas', Icon: Droplets, content: () => <PumpsTab /> },
  rutas: { label: 'Rutas', Icon: Route, content: () => <RoutesTab /> },
  triaje: { label: 'Triaje', Icon: ClipboardCheck, content: () => <TriageTab /> },
  alertas: { label: 'Alertas', Icon: Bell, content: () => <AlertsTab /> },
  mapa: { label: 'Mapa y alertas', Icon: MapIcon, content: () => <CitizenMapTab /> },
  reportar: { label: 'Reportar aniego', Icon: Megaphone, content: () => <CitizenReportTab /> },
}

/**
 * Panel único de operaciones. Escritorio: columna derecha fija de 380 px bajo la barra
 * superior. Móvil (< 768 px): panel inferior colapsable con asa.
 */
export function SidePanel() {
  const { state, dispatch } = useViewer()
  const { pending } = useTriajeStore()
  const baseId = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const tabs = visibleTabs(state.view)
  const collapsed = state.sheetCollapsed

  const tabDomId = (tab: TabId) => `${baseId}-tab-${tab}`
  const panelDomId = `${baseId}-panel`

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    else return
    e.preventDefault()
    const target = tabs[next]
    if (target === undefined) return
    dispatch({ type: 'setTab', tab: target })
    refs.current[next]?.focus()
  }

  const active = TAB_DEFS[state.tab]

  return (
    <aside
      aria-label={state.view === 'operador' ? 'Panel del Operador COER' : 'Panel ciudadano'}
      className={twMerge(
        // Móvil: panel inferior fijo.
        'fixed inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-2xl border-t border-slate-800 bg-slate-950/95 shadow-2xl backdrop-blur-md transition-[height] duration-200 motion-reduce:transition-none',
        collapsed ? 'h-16' : 'h-[58dvh]',
        // Escritorio: columna fija, altura completa bajo la barra superior.
        'md:static md:z-auto md:h-auto md:w-[380px] md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:shadow-none',
      )}
    >
      <button
        type="button"
        onClick={() => dispatch({ type: 'setSheetCollapsed', collapsed: !collapsed })}
        aria-expanded={!collapsed}
        aria-controls={panelDomId}
        className="flex min-h-11 w-full shrink-0 flex-col items-center justify-center gap-0.5 text-xs text-slate-400 md:hidden"
      >
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-slate-600" />
        <span className="flex items-center gap-1">
          {collapsed ? <ChevronUp aria-hidden="true" className="size-3.5" /> : <ChevronDown aria-hidden="true" className="size-3.5" />}
          {collapsed ? 'Mostrar panel' : 'Ver mapa completo'}
        </span>
      </button>

      <div
        role="tablist"
        aria-label="Módulos"
        className={twMerge('flex shrink-0 gap-1 border-b border-slate-800 px-2 pb-2 md:flex md:pt-2', collapsed && 'hidden')}
      >
        {tabs.map((tab, index) => {
          const { label, Icon } = TAB_DEFS[tab]
          const selected = tab === state.tab
          const badge = tab === 'triaje' && pending.length > 0 ? pending.length : null
          return (
            <button
              key={tab}
              ref={(el) => {
                refs.current[index] = el
              }}
              type="button"
              role="tab"
              id={tabDomId(tab)}
              aria-selected={selected}
              aria-controls={panelDomId}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                dispatch({ type: 'setTab', tab })
                if (collapsed) dispatch({ type: 'setSheetCollapsed', collapsed: false })
              }}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={twMerge(
                'relative flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 rounded-md px-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-cyan-500',
                selected ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200',
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
              {badge !== null && (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold tabular-nums text-slate-950" aria-label={`${badge} pendientes`}>
                  {badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {state.view === 'operador' && !collapsed && (
        <div className="shrink-0 border-b border-slate-800 p-2 md:hidden">
          <TimelineDock className="border-0 bg-transparent p-0 shadow-none" />
        </div>
      )}

      <div
        role="tabpanel"
        id={panelDomId}
        aria-labelledby={tabDomId(state.tab)}
        className={twMerge('min-h-0 flex-1 overflow-y-auto overscroll-contain p-3', collapsed && 'hidden md:block')}
      >
        <PanelErrorBoundary key={`${state.view}-${state.tab}`} name={active.label}>
          {active.content()}
        </PanelErrorBoundary>
      </div>
    </aside>
  )
}
