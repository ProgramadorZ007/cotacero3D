// Calibra el estado inicial del visor sobre el dataset real de Chiclayo:
// desde el segundo 0 debe haber Nivel 2 y 3, impacto de motobombas y una ruta desviada.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDataset, parseWeatherCache } from "../../engine/index";
import { initialViewerState } from "../../ui/state/viewerState";
import { createEngineContext } from "./engineContext";
import { createEngineSimulator } from "./engineDataSource";

function readJson(rel: string): unknown {
  return JSON.parse(readFileSync(resolve(process.cwd(), rel), "utf-8")) as unknown;
}

const dataset = loadDataset(readJson("public/data/chiclayo-base.json"));
const weather = parseWeatherCache(readJson("public/data/open-meteo-cache.json"));
if (!dataset.ok || !weather.ok) throw new Error("No se pudo cargar el dataset real.");

const ctx = createEngineContext(dataset.value, weather.value);
const sim = createEngineSimulator(ctx);
const s = initialViewerState;

const snap = sim.snapshot({
  scenario: s.scenario,
  hour: s.hour,
  k: s.k,
  blockedEdgeIds: [],
  route: { origin: s.origin.position, destination: s.destination.position, profile: s.profile },
});

describe("estado inicial del visor (dataset real)", () => {
  it("hay tramos en Nivel 2 y en Nivel 3", () => {
    const levels = snap.edgeLevelsBefore ?? snap.edgeLevels;
    const values = [...levels.values()];
    console.info(`[inicial] ${s.scenario} +${s.hour} h: N2=${values.filter((l) => l === 2).length} N3=${values.filter((l) => l === 3).length}`);
    expect(values.filter((l) => l === 2).length).toBeGreaterThan(0);
    expect(values.filter((l) => l === 3).length).toBeGreaterThan(0);
    expect(snap.maxLevel).toBe(3);
  }, 120_000);

  it("las motobombas cambian el Antes frente al Después", () => {
    const [population, , roads] = snap.indicators;
    console.info(`[inicial] población ${population.before}→${population.after}, vías N3 ${roads.before}→${roads.after}`);
    expect(snap.pumps.length).toBeGreaterThan(0);
    expect(population.after > population.before || roads.after < roads.before).toBe(true);
  }, 120_000);

  it("la ruta inicial existe y evita una vía directa en Nivel 3", () => {
    const route = snap.tacticalRoute;
    expect(route).not.toBeNull();
    console.info(`[inicial] ruta found=${route?.found} directBlocked=${route?.directBlocked} demora=${route?.delayMin?.toFixed(1)} min`);
    expect(route?.found).toBe(true);
    expect(route?.directBlocked).toBe(true);
    expect(route?.level3AvoidedCount).toBeGreaterThan(0);
    expect(route?.delayMin ?? 0).toBeGreaterThan(0);
  }, 120_000);

  it("informa la lluvia estimada y el estado de los hospitales", () => {
    expect(snap.rainMmH).toBeGreaterThanOrEqual(0);
    expect(snap.hospitals?.length).toBe(ctx.hospitals.length);
  }, 120_000);
});
