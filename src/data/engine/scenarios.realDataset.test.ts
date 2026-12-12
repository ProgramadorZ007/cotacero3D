// Calibración de los escenarios sintéticos sobre el dataset real de Chiclayo.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDataset, parseWeatherCache } from "../../engine/index";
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
const totalEdges = ctx.network.edges.length;

function counts(scenario: "tormenta-moderada" | "nino-costero", hour: number) {
  const snap = sim.snapshot({ scenario, hour, k: 0, blockedEdgeIds: [] });
  let n2 = 0;
  let n3 = 0;
  for (const level of snap.edgeLevels.values()) {
    if (level === 2) n2++;
    else if (level === 3) n3++;
  }
  return { snap, n2, n3 };
}

describe("escenarios sintéticos sobre el dataset real", () => {
  it("hora 0: todos los tramos en Nivel 1", () => {
    for (const s of ["tormenta-moderada", "nino-costero"] as const) {
      const { snap } = counts(s, 0);
      expect(snap.edgeLevels.size).toBe(0);
      expect(snap.maxLevel).toBe(1);
    }
  }, 60_000);

  it("hora 48: tormenta-moderada y nino-costero cumplen los umbrales", () => {
    const t = counts("tormenta-moderada", 48);
    const n = counts("nino-costero", 48);
    console.info(`[8.6] tramos=${totalEdges} tormenta N2=${t.n2} N3=${t.n3} nino N2=${n.n2} N3=${n.n3}`);
    expect(t.n2 + t.n3).toBeGreaterThanOrEqual(1);
    expect(t.n3 / totalEdges).toBeLessThan(0.25);
    expect(n.n3).toBeGreaterThanOrEqual(1);
    expect(n.n2 + n.n3).toBeGreaterThanOrEqual(t.n2 + t.n3);
  }, 120_000);
});
