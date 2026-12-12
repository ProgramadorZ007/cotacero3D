import { describe, expect, it } from "vitest";
import { attachEngineWorker, type WorkerScopeLike } from "./engine.worker";
import { MINI_DATASET, MINI_WEATHER } from "./testing/miniDataset";
import type { FromWorker } from "./workerProtocol";

function makeScope(): { scope: WorkerScopeLike; sent: FromWorker[] } {
  const sent: FromWorker[] = [];
  const scope: WorkerScopeLike = { postMessage: (m) => void sent.push(m), onmessage: null };
  return { scope, sent };
}

describe("engine.worker", () => {
  it("responde ready tras init y result tras compute", () => {
    const { scope, sent } = makeScope();
    const handle = attachEngineWorker(scope);
    handle({ type: "init", dataset: MINI_DATASET, weather: MINI_WEATHER });
    handle({
      type: "compute",
      id: 7,
      query: { scenario: "tormenta-moderada", hour: 10, k: 2, blockedEdgeIds: [] },
    });
    expect(sent[0]).toEqual({ type: "ready" });
    expect(sent[1]?.type).toBe("result");
    expect(sent[1]).toMatchObject({ id: 7 });
  });

  it("responde failure en español si compute llega antes de init", () => {
    const { scope, sent } = makeScope();
    const handle = attachEngineWorker(scope);
    handle({
      type: "compute",
      id: 1,
      query: { scenario: "pronostico-48h", hour: 0, k: 0, blockedEdgeIds: [] },
    });
    expect(sent[0]).toMatchObject({ type: "failure", id: 1 });
  });
});
