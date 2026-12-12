import { useMemo } from 'react'
import { Ban, Megaphone, Navigation, Waves } from 'lucide-react'
import type { FloodLevel } from '../../../types/domain'
import { useTriajeStore } from '../../../features/triaje/triajeStore'
import { RouteFinder } from '../RouteFinder'
import { useSnapshot, useViewer } from '../../state/ViewerProvider'

interface ZoneToAvoid {
  name: string
  level: FloodLevel
  count: number
}

/** Pestaña "Mapa y alertas" del Ciudadano: zonas a evitar, avisos vigentes y ruta segura. */
export function CitizenMapTab() {
  const { edgeLevels, bulletins } = useSnapshot()
  const { network } = useViewer()
  const { confirmed } = useTriajeStore()

  const zones = useMemo<ZoneToAvoid[]>(() => {
    const byName = new Map<string, ZoneToAvoid>()
    for (const edge of network.edges) {
      const level = edgeLevels.get(edge.id)
      if (level === undefined || level < 2 || !edge.name) continue
      const prev = byName.get(edge.name)
      if (prev) {
        prev.count++
        if (level > prev.level) prev.level = level
      } else {
        byName.set(edge.name, { name: edge.name, level, count: 1 })
      }
    }
    return [...byName.values()]
      .sort((a, b) => b.level - a.level || b.count - a.count || a.name.localeCompare(b.name, 'es'))
      .slice(0, 6)
  }, [network.edges, edgeLevels])

  const verified = confirmed.filter((r) => (r.finalLevel ?? 1) >= 2)

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Zonas a evitar" className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
          <Ban aria-hidden="true" className="size-4 text-red-400" /> Zonas a evitar ahora
        </h3>
        {zones.length === 0 ? (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
            No hay vías con anegamiento estimado en este momento.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {zones.map((z) => (
              <li
                key={z.name}
                className={`flex items-start gap-2 rounded-lg border p-2.5 text-sm ${
                  z.level === 3 ? 'border-red-500/50 bg-red-500/10 text-red-100' : 'border-amber-500/50 bg-amber-500/10 text-amber-100'
                }`}
              >
                <Waves aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>
                  <strong className="font-semibold">{z.name}</strong>:{' '}
                  {z.level === 3 ? 'no cruces, vía bloqueada (más de 30 cm estimado).' : 'pasa con cuidado (15–30 cm estimado).'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Avisos vigentes" className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
          <Megaphone aria-hidden="true" className="size-4 text-cyan-400" /> Avisos vigentes
        </h3>
        {verified.length === 0 && bulletins.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">Sin avisos del COER por ahora.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-xs text-slate-300">
            {verified.map((r) => (
              <li key={r.id} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                <span className="font-semibold text-slate-100">Verificado por el COER:</span> {r.locationLabel ?? 'punto reportado'}
                {r.finalLevel === 3 ? ', vía cerrada.' : ', anegamiento moderado estimado.'}
              </li>
            ))}
            {bulletins.slice(0, 3).map((b) => (
              <li key={b.id} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                <span className="font-semibold text-slate-100">{b.roadName}:</span> {b.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Ruta segura" className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
          <Navigation aria-hidden="true" className="size-4 text-cyan-400" /> Buscar ruta segura
        </h3>
        <RouteFinder simple />
      </section>
    </div>
  )
}
