import { mulberry32 } from "../prng";
import {
  GRID_PARAMS,
  HEIGHT_BANDS,
  HOSPITAL_SPECS,
  type BuildingCollection,
  type BuildingFeature,
  type BuildingProperties,
  type GridParams,
} from "./buildingSpecs";

/** Metros por grado de latitud. */
const METERS_PER_DEG_LAT = 111_320;

const HOSPITAL_MIN_HEIGHT_M = 18;
const HOSPITAL_MAX_HEIGHT_M = 30;

export const BUILDINGS_GENERATOR_NAME = "cotacero3d/generateBuildings";
export const BUILDINGS_NOTE = "Datos sintéticos ilustrativos";

export interface BuildingsMetadata {
  generator: string;
  seed: number;
  note: string;
}

/** FeatureCollection de edificios con el miembro `metadata` (Req. 11.5). */
export type GeneratedBuildingCollection = BuildingCollection & {
  metadata: BuildingsMetadata;
};

export type GenerateBuildingsOptions = Partial<GridParams>;

/** Rectángulo en metros locales (x = este, y = norte) respecto al centro. */
interface RectM {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function rectsOverlap(a: RectM, b: RectM): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/** Muestrea una altura de la distribución por tramos. */
function sampleHeight(rand: () => number): number {
  const pick = rand();
  const u = rand();
  let acc = 0;
  for (const band of HEIGHT_BANDS) {
    acc += band.weight;
    if (pick < acc) {
      return band.minM + u * (band.maxM - band.minM);
    }
  }
  const last = HEIGHT_BANDS[HEIGHT_BANDS.length - 1];
  return last.minM + u * (last.maxM - last.minM);
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/**
 * Genera edificios sintéticos de forma determinista (sin Math.random).
 * Misma `seed` y `options` producen la misma salida.
 */
export function generateBuildings(
  seed: number,
  options: GenerateBuildingsOptions = {},
): GeneratedBuildingCollection {
  const params: GridParams = { ...GRID_PARAMS, ...options };
  const rand = mulberry32(seed);

  const [centerLng, centerLat] = params.center;
  const dLatPerM = 1 / METERS_PER_DEG_LAT;
  const dLngPerM = 1 / (METERS_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180));

  /** Anillo cerrado antihorario (y hacia el norte) a partir de un rectángulo en metros. */
  const ringFromRect = (r: RectM): number[][] => {
    const pt = (x: number, y: number): number[] => [
      round(centerLng + x * dLngPerM, 7),
      round(centerLat + y * dLatPerM, 7),
    ];
    return [pt(r.minX, r.minY), pt(r.maxX, r.minY), pt(r.maxX, r.maxY), pt(r.minX, r.maxY), pt(r.minX, r.minY)];
  };

  // Hospitales como rectángulos en metros locales.
  const hospitals = HOSPITAL_SPECS.map((spec) => {
    const cx = (spec.center[0] - centerLng) / dLngPerM;
    const cy = (spec.center[1] - centerLat) / dLatPerM;
    const rect: RectM = {
      minX: cx - spec.widthM / 2,
      maxX: cx + spec.widthM / 2,
      minY: cy - spec.depthM / 2,
      maxY: cy + spec.depthM / 2,
    };
    const height = Math.min(HOSPITAL_MAX_HEIGHT_M, Math.max(HOSPITAL_MIN_HEIGHT_M, spec.heightM));
    return { spec, rect, height };
  });

  // Malla de manzanas centrada en el origen local.
  const pitch = params.blockSizeM + params.streetWidthM;
  const cols = Math.max(1, Math.floor((params.widthM + params.streetWidthM) / pitch));
  const rows = Math.max(1, Math.floor((params.heightM + params.streetWidthM) / pitch));
  const gridW = cols * pitch - params.streetWidthM;
  const gridH = rows * pitch - params.streetWidthM;
  const originX = -gridW / 2;
  const originY = -gridH / 2;
  const lotW = params.blockSizeM / params.lotsX;
  const lotH = params.blockSizeM / params.lotsY;

  const common: BuildingProperties[] = [];
  const commonRects: RectM[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const blockX = originX + col * pitch;
      const blockY = originY + row * pitch;
      for (let ly = 0; ly < params.lotsY; ly++) {
        for (let lx = 0; lx < params.lotsX; lx++) {
          // Número fijo de sorteos por lote para mantener estable el flujo del PRNG.
          const skip = rand() < params.skipProbability;
          const sW = rand() * params.maxSetbackM;
          const sE = rand() * params.maxSetbackM;
          const sS = rand() * params.maxSetbackM;
          const sN = rand() * params.maxSetbackM;
          const height = sampleHeight(rand);
          const missing = rand() < params.missingHeightProbability;
          const nullInstead = rand() < 0.5;
          if (skip) continue;

          const x0 = blockX + lx * lotW;
          const y0 = blockY + ly * lotH;
          const rect: RectM = {
            minX: x0 + sW,
            maxX: x0 + lotW - sE,
            minY: y0 + sS,
            maxY: y0 + lotH - sN,
          };
          if (hospitals.some((h) => rectsOverlap(rect, h.rect))) continue;

          const props: BuildingProperties = { isHospital: false };
          if (!missing) props.height = round(height, 1);
          else if (nullInstead) props.height = null;
          common.push(props);
          commonRects.push(rect);
        }
      }
    }
  }

  // Garantiza al menos un edificio sin altura válida (Req. 3.3).
  const hasInvalid = common.some((p) => typeof p.height !== "number");
  if (!hasInvalid && common.length > 0) {
    common[0] = { isHospital: false, height: null };
  }

  const features: BuildingFeature[] = common.map((properties, i) => ({
    type: "Feature",
    id: "",
    properties,
    geometry: { type: "Polygon", coordinates: [ringFromRect(commonRects[i])] },
  }));

  for (const h of hospitals) {
    features.push({
      type: "Feature",
      id: "",
      properties: { name: h.spec.name, height: h.height, isHospital: true },
      geometry: { type: "Polygon", coordinates: [ringFromRect(h.rect)] },
    });
  }

  features.forEach((f, i) => {
    f.id = `bld-${String(i).padStart(4, "0")}`;
  });

  return {
    type: "FeatureCollection",
    features,
    metadata: { generator: BUILDINGS_GENERATOR_NAME, seed, note: BUILDINGS_NOTE },
  };
}
