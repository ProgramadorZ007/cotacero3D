import { describe, expect, it } from "vitest";
import { optimizePumps } from "../../engine/index";
import { createEngineContext } from "./engineContext";
import {
  createEngineDataSource,
  createEngineSimulator,
} from "./engineDataSource";
import { MINI_DATASET, MINI_WEATHER } from "./testing/miniDataset";

describe("createEngineSimulator", () => {
  const ctx = createEngineContext(MINI_DATASET, MINI_WEATHER);

  it("normaliza hora y K, y devuelve el mismo Snapshot en caché", () => {
    const sim = createEngineSimulator(ctx);
    const a = sim.snapshot({
      scenario: "tormenta-moderada",
      hour: 99.7,
      k: 50,
      blockedEdgeIds: [],
    });
    const b = sim.snapshot({
      scenario: "tormenta-moderada",
      hour: 48,
      k: 10,
      blockedEdgeIds: [],
    });
    expect(b).toBe(a);
    expect(a.pumps.length).toBeLessThanOrEqual(10);
    expect(a.incidents).toEqual([]);
    expect(a.indicators).toHaveLength(3);
  });

  it("es determinista y cachea el plan entre valores de K", () => {
    let calls = 0;
    const counting = {
      optimizePumps: ((...args: Parameters<typeof optimizePumps>) => {
        calls++;
        return optimizePumps(...args);
      }) as typeof optimizePumps,
    };
    const sim = createEngineSimulator(ctx, counting);
    const q = {
      scenario: "nino-costero" as const,
      hour: 40,
      blockedEdgeIds: [],
    };
    const s3 = sim.snapshot({ ...q, k: 3 });
    sim.snapshot({ ...q, k: 5 });
    expect(calls).toBe(1);
    const other = createEngineSimulator(ctx);
    expect(other.snapshot({ ...q, k: 3 })).toEqual(s3);
  });

  it("con bloqueos maxLevel es 3", () => {
    const sim = createEngineSimulator(ctx);
    const edgeId = MINI_DATASET.graph.edges[0].id;
    const s = sim.snapshot({
      scenario: "pronostico-48h",
      hour: 0,
      k: 0,
      blockedEdgeIds: [edgeId],
    });
    expect(s.maxLevel).toBe(3);
  });

  it("el adaptador cumple SimulationDataSource", () => {
    const ds = createEngineDataSource(createEngineSimulator(ctx));
    const s = ds.getSnapshot("tormenta-moderada", 14, 2);
    expect(s.edgeLevels).toBeInstanceOf(Map);
  });
});
