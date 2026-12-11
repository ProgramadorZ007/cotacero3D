import type { Feature, FeatureCollection, Polygon } from "geojson";

/** Propiedades de un edificio. `height` puede faltar o ser inválida en datos externos. */
export interface BuildingProperties {
  name?: string;
  /** Altura en metros. */
  height?: number | null;
  isHospital: boolean;
}

export type BuildingFeature = Feature<Polygon, BuildingProperties>;
export type BuildingCollection = FeatureCollection<Polygon, BuildingProperties>;

/** Semilla fija del generador (Req. 11.5). */
export const BUILDINGS_SEED = 20250101;

/** Centro del recuadro [lng, lat]. */
export const BUILDINGS_CENTER: readonly [number, number] = [-79.8409, -6.7714];

/** Parámetros de la malla urbana sintética. Las medidas están en metros. */
export interface GridParams {
  center: readonly [lng: number, lat: number];
  /** Ancho (este-oeste) del recuadro. */
  widthM: number;
  /** Alto (norte-sur) del recuadro. */
  heightM: number;
  /** Lado de cada manzana. */
  blockSizeM: number;
  /** Ancho de las calles entre manzanas. */
  streetWidthM: number;
  /** Lotes por manzana: columnas (E-O) y filas (N-S). */
  lotsX: number;
  lotsY: number;
  /** Retranqueo máximo aleatorio por lado. */
  maxSetbackM: number;
  /** Probabilidad de omitir un lote (parques, solares). */
  skipProbability: number;
  /** Probabilidad de omitir o anular `height` (ejercita Req. 3.3). */
  missingHeightProbability: number;
}

export const GRID_PARAMS: GridParams = {
  center: BUILDINGS_CENTER,
  widthM: 1800,
  heightM: 1400,
  blockSizeM: 80,
  streetWidthM: 20,
  lotsX: 2,
  lotsY: 3,
  maxSetbackM: 2,
  skipProbability: 0.08,
  missingHeightProbability: 0.02,
};

/** Tramos de la distribución de alturas, sesgada a edificios bajos. Los pesos suman 1. */
export interface HeightBand {
  weight: number;
  minM: number;
  maxM: number;
}

export const HEIGHT_BANDS: readonly HeightBand[] = [
  { weight: 0.7, minM: 6, maxM: 12 },
  { weight: 0.25, minM: 12, maxM: 24 },
  { weight: 0.05, minM: 24, maxM: 40 },
];

/** Hospital ilustrativo: rectángulo centrado en `center`. Posiciones aproximadas, no reales. */
export interface HospitalSpec {
  name: string;
  center: readonly [lng: number, lat: number];
  widthM: number;
  depthM: number;
  heightM: number;
}

export const HOSPITAL_SPECS: readonly HospitalSpec[] = [
  {
    name: "Hospital Regional Lambayeque",
    center: [-79.8462, -6.7681],
    widthM: 60,
    depthM: 40,
    heightM: 28,
  },
  {
    name: "Hospital Las Mercedes",
    center: [-79.8371, -6.7752],
    widthM: 60,
    depthM: 40,
    heightM: 24,
  },
  {
    name: "Hospital Referencial Chiclayo",
    center: [-79.8409, -6.7790],
    widthM: 60,
    depthM: 40,
    heightM: 20,
  },
];
