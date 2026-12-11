import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateBuildings } from "../src/data/buildings/generateBuildings";
import { BUILDINGS_SEED } from "../src/data/buildings/buildingSpecs";

const OUTPUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../public/data/edificios-chiclayo.geojson",
);

/** Redondea recursivamente los números (coordenadas) a 6 decimales. */
function roundCoords(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(roundCoords);
  if (typeof value === "number") return Math.round(value * 1e6) / 1e6;
  return value;
}

const collection = generateBuildings(BUILDINGS_SEED);
const output = {
  ...collection,
  features: collection.features.map((f) => ({
    ...f,
    geometry: { ...f.geometry, coordinates: roundCoords(f.geometry.coordinates) },
  })),
};

mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, JSON.stringify(output) + "\n", "utf8");
console.log(`Escrito ${OUTPUT} (${output.features.length} edificios)`);
