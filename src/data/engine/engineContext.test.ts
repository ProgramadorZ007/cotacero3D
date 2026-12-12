import { describe, expect, it } from "vitest";
import { createEngineContext } from "./engineContext";
import { MINI_DATASET, MINI_WEATHER } from "./testing/miniDataset";

describe("createEngineContext", () => {
  const ctx = createEngineContext(MINI_DATASET, MINI_WEATHER);

  it("construye la red desde el grafo del dataset", () => {
    expect(ctx.network.origin).toBe("motor");
    expect(ctx.network.edges).toBe(MINI_DATASET.graph.edges);
    expect(ctx.network.edgeIds.size).toBe(MINI_DATASET.graph.edges.length);
    expect(ctx.baseline.edgeCount).toBe(MINI_DATASET.graph.edges.length);
  });

  it("selecciona solo hospitales y su nodo", () => {
    expect(ctx.hospitals.map((h) => h.facility.id)).toEqual(["h1", "h2", "h3"]);
    const nodeIds = new Set(MINI_DATASET.graph.nodes.map((n) => n.id));
    for (const h of ctx.hospitals) expect(nodeIds.has(h.nodeId)).toBe(true);
  });

  it("usa todos los establecimientos si no hay hospitales", () => {
    const clinics = MINI_DATASET.healthFacilities.filter((f) => f.kind !== "hospital");
    const c = createEngineContext({ ...MINI_DATASET, healthFacilities: clinics }, MINI_WEATHER);
    expect(c.hospitals).toHaveLength(clinics.length);
  });

  it("calcula la línea base en Nivel 1 puro", () => {
    expect(ctx.baseline.reachableHospitals).toBe(3);
    expect(ctx.baseline.connectedPopulation).toBeGreaterThan(0);
  });

  it("lista celdas con tramos, distintas y ordenadas", () => {
    const sorted = [...ctx.routedCellIds].sort();
    expect(ctx.routedCellIds).toEqual(sorted);
    expect(new Set(ctx.routedCellIds).size).toBe(ctx.routedCellIds.length);
    expect(ctx.routedCellIds.length).toBeGreaterThan(0);
  });

  it("usa la red entregada y es determinista", () => {
    const edges = MINI_DATASET.graph.edges.slice(0, 5);
    const network = { edges, edgeIds: new Set(edges.map((e) => e.id)), origin: "simulado" as const };
    const c = createEngineContext(MINI_DATASET, MINI_WEATHER, network);
    expect(c.network).toBe(network);
    expect(c.baseline.edgeCount).toBe(5);
    expect(createEngineContext(MINI_DATASET, MINI_WEATHER).baseline).toEqual(ctx.baseline);
  });
});
