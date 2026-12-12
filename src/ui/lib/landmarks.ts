import type { LngLat } from '../../types/domain'
import { CHICLAYO_KNOWN_LOCATIONS } from '../../features/triaje/chiclayoLocations'

export type LandmarkKind = 'hospital' | 'cruce' | 'plaza'

export interface Landmark {
  id: string
  label: string
  /** Etiqueta corta para el mapa. */
  shortLabel: string
  position: LngLat
  kind: LandmarkKind
}

/**
 * Hitos para elegir origen y destino. Hospitales: posición de OSM en
 * `chiclayo-base.json`; cruces: nodos reales del grafo (ver chiclayoLocations.ts).
 */
const HOSPITALS: readonly Landmark[] = [
  {
    id: 'hosp-las-mercedes',
    label: 'Hospital Regional Docente Las Mercedes',
    shortLabel: 'H. Las Mercedes',
    position: [-79.84304073157894, -6.7725188],
    kind: 'hospital',
  },
  {
    id: 'hosp-naylamp',
    label: 'Hospital Naylamp',
    shortLabel: 'H. Naylamp',
    position: [-79.8425246, -6.776274320000001],
    kind: 'hospital',
  },
  {
    id: 'hosp-sisol',
    label: 'SISOL Salud Chiclayo',
    shortLabel: 'SISOL',
    position: [-79.8528835904762, -6.770645276190475],
    kind: 'hospital',
  },
]

const SHORT: Readonly<Record<string, string>> = {
  'elvira-garcia': 'Av. Elvira García',
  bolognesi: 'Bolognesi / Balta',
  'saenz-pena': 'Sáenz Peña',
  'plaza-armas': 'Plaza de Armas',
  'hospital-las-mercedes': 'Acceso Las Mercedes',
  'bolognesi-santa-victoria': 'Bolognesi / Sta. Victoria',
}

export const LANDMARKS: readonly Landmark[] = [
  ...CHICLAYO_KNOWN_LOCATIONS.filter((l) => l.id !== 'hospital-las-mercedes').map(
    (l): Landmark => ({
      id: l.id,
      label: l.label,
      shortLabel: SHORT[l.id] ?? l.label,
      position: l.position,
      kind: l.id === 'plaza-armas' ? 'plaza' : 'cruce',
    }),
  ),
  ...HOSPITALS,
]

/**
 * Ruta inicial: Plaza de Armas → Av. Bolognesi con Santa Victoria. En el escenario
 * inicial (El Niño Costero, +40 h) el tramo directo cruza vías en Nivel 3 y el
 * ruteo seguro las rodea, así el desvío se ve desde el primer render.
 */
export const DEFAULT_ORIGIN_ID = 'plaza-armas'
export const DEFAULT_DESTINATION_ID = 'bolognesi-santa-victoria'

export function landmarkById(id: string): Landmark {
  const found = LANDMARKS.find((l) => l.id === id)
  if (!found) throw new Error(`Hito desconocido: ${id}`)
  return found
}

/** Hitos que se rotulan en el mapa (también en el modo sin conexión). */
export const MAP_LABEL_LANDMARKS: readonly Landmark[] = LANDMARKS.filter((l) => l.kind !== 'hospital')
