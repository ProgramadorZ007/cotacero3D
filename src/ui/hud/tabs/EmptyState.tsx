export const EMPTY_TAB_MESSAGE = 'No hay datos para el escenario seleccionado'

/** Mensaje de pestaña sin elementos (Req. 8.9). */
export function EmptyState() {
  return <p className="py-6 text-center text-sm text-slate-400">{EMPTY_TAB_MESSAGE}</p>
}
