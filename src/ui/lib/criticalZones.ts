import type { LngLat } from '../../types/domain'

export interface CriticalZone {
  name: string
  center: LngLat
  radiusM: number
}

/**
 * Las 5 zonas críticas de referencia (sin DEM) que el motor usa como depresiones.
 * Copia de `scripts/data/depresiones-chiclayo.json`, con la que se generó
 * `public/data/chiclayo-base.json`. Son supuestos manuales, no un modelo de elevación.
 */
export const CRITICAL_ZONES: readonly CriticalZone[] = [
  { name: 'Eje Av. Elvira García y García', center: [-79.857, -6.7736], radiusM: 500 },
  { name: 'Entorno Hospital Regional Docente Las Mercedes', center: [-79.84307, -6.77248], radiusM: 350 },
  { name: 'Paseo Las Musas / Av. Santa Victoria', center: [-79.8402, -6.779], radiusM: 300 },
  { name: 'Cruce Av. Bolognesi con Av. Sáenz Peña', center: [-79.8362, -6.7742], radiusM: 300 },
  { name: 'Sector oeste Av. Leguía', center: [-79.8585, -6.7645], radiusM: 400 },
]

export const CRITICAL_ZONES_NOTE = '5 zonas críticas de referencia (sin DEM)'

/** Polígono aproximado de un círculo geodésico (anillo cerrado). */
export function circlePolygon(center: LngLat, radiusM: number, steps = 48): number[][] {
  const [lng, lat] = center
  const dLat = radiusM / 111_320
  const dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180))
  const ring: number[][] = []
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return ring
}
