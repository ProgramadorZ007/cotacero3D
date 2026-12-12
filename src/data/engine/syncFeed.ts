// Alimentador síncrono para la Fuente_Simulada. Sin React, DOM ni MapLibre.

import type {
  SimulationDataSource,
  SimulationSnapshot,
} from "../simulated/types";
import type { FeedState, SnapshotFeed, SnapshotQuery } from "./types";

function compute(
  source: SimulationDataSource,
  query: SnapshotQuery,
): SimulationSnapshot {
  return source.getSnapshot(query.scenario, query.hour, query.k);
}

/**
 * Calcula de forma síncrona en `request`, deja `computing` en falso y solo
 * publica un nuevo estado (y notifica) cuando el Snapshot cambia.
 */
export function createSyncFeed(
  source: SimulationDataSource,
  initialQuery: SnapshotQuery,
): SnapshotFeed {
  let state: FeedState = {
    snapshot: compute(source, initialQuery),
    computing: false,
    error: null,
  };
  let disposed = false;
  const listeners = new Set<() => void>();

  return {
    getState: () => state,
    subscribe(listener) {
      if (disposed) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    request(query) {
      if (disposed) return;
      const snapshot = compute(source, query);
      if (snapshot === state.snapshot) return;
      state = { snapshot, computing: false, error: null };
      for (const listener of [...listeners]) listener();
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}
