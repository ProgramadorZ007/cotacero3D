import { describe, expect, it, vi } from "vitest";
import { createSyncFeed } from "./syncFeed";
import type { SnapshotQuery } from "./types";
import type {
  SimulationDataSource,
  SimulationSnapshot,
} from "../simulated/types";

function snap(): SimulationSnapshot {
  const ind = { id: "vias-nivel-3", before: 0, after: 0, max: 1, unit: "vías" } as const;
  const a = { ...ind, id: "poblacion-conectada", unit: "personas" } as const;
  const b = { ...ind, id: "hospitales-accesibles", unit: "hospitales" } as const;
  return {
    maxLevel: 1,
    ambulanceRoute: null,
    edgeLevels: new Map(),
    pumps: [],
    incidents: [],
    bulletins: [],
    indicators: [a, b, ind],
  };
}

const q = (hour: number): SnapshotQuery => ({
  scenario: "pronostico-48h",
  hour,
  k: 2,
  blockedEdgeIds: [],
});

describe("createSyncFeed", () => {
  const byHour = new Map<number, SimulationSnapshot>();
  const source: SimulationDataSource = {
    getSnapshot: (_s, hour) => {
      let s = byHour.get(hour);
      if (!s) {
        s = snap();
        byHour.set(hour, s);
      }
      return s;
    },
  };

  it("calcula el estado inicial sin cálculo en curso ni error", () => {
    const feed = createSyncFeed(source, q(0));
    expect(feed.getState().computing).toBe(false);
    expect(feed.getState().error).toBeNull();
    expect(feed.getState().snapshot).toBe(source.getSnapshot("pronostico-48h", 0, 2));
  });

  it("mantiene la referencia y no notifica si el Snapshot no cambia", () => {
    const feed = createSyncFeed(source, q(1));
    const before = feed.getState();
    const listener = vi.fn();
    feed.subscribe(listener);
    feed.request(q(1));
    expect(feed.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("publica y notifica cuando el Snapshot cambia", () => {
    const feed = createSyncFeed(source, q(2));
    const before = feed.getState();
    const listener = vi.fn();
    const off = feed.subscribe(listener);
    feed.request(q(3));
    expect(feed.getState()).not.toBe(before);
    expect(feed.getState().snapshot).toBe(source.getSnapshot("pronostico-48h", 3, 2));
    expect(feed.getState().computing).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    feed.request(q(4));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
