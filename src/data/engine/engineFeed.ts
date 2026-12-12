// Alimentador asíncrono del Motor (Worker o hilo principal). Sin React ni MapLibre.

import type { SimulationSnapshot } from "../simulated/types";
import { createEngineContext } from "./engineContext";
import { createEngineSimulator, type EngineSimulator } from "./engineDataSource";
import type { LoadedEngineData } from "./loadEngineData";
import { routeSignature } from "./tacticalRoute";
import type {
  EngineDeps,
  FeedState,
  SnapshotFeed,
  SnapshotQuery,
} from "./types";
import type { FromWorker, ToWorker } from "./workerProtocol";

export interface ComputeRunner {
  init(data: LoadedEngineData): Promise<void>;
  compute(query: SnapshotQuery): Promise<SimulationSnapshot>;
  dispose(): void;
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Error desconocido en el cálculo del motor.";
}

/** Runner en un Worker de módulo, con el protocolo de workerProtocol.ts. */
export function createWorkerRunner(): ComputeRunner {
  let worker: Worker | null = null;
  let nextId = 1;
  let disposed = false;
  let ready = false;
  let rejectInit: ((reason: Error) => void) | null = null;
  let resolveInit: (() => void) | null = null;
  const pending = new Map<
    number,
    {
      resolve: (snapshot: SimulationSnapshot) => void;
      reject: (reason: Error) => void;
    }
  >();

  function failAll(error: Error): void {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  }

  function post(message: ToWorker): void {
    worker?.postMessage(message);
  }

  function onMessage(event: MessageEvent<FromWorker>): void {
    const data = event.data;
    if (data.type === "ready") {
      ready = true;
      resolveInit?.();
      resolveInit = null;
      rejectInit = null;
      return;
    }
    if (data.type === "result") {
      const entry = pending.get(data.id);
      if (entry) {
        pending.delete(data.id);
        entry.resolve(data.snapshot);
      }
      return;
    }
    const error = new Error(data.message);
    if (data.id !== undefined) {
      const entry = pending.get(data.id);
      if (entry) {
        pending.delete(data.id);
        entry.reject(error);
      }
    } else if (!ready && rejectInit) {
      rejectInit(error);
      rejectInit = null;
      resolveInit = null;
    } else {
      failAll(error);
    }
  }

  function onError(): void {
    const error = new Error("El Worker del motor falló.");
    if (!ready && rejectInit) {
      rejectInit(error);
      rejectInit = null;
      resolveInit = null;
    }
    failAll(error);
  }

  return {
    init(data) {
      return new Promise<void>((resolve, reject) => {
        if (disposed) {
          reject(new Error("El Worker del motor ya fue liberado."));
          return;
        }
        try {
          worker = new Worker(new URL("./engine.worker.ts", import.meta.url), {
            type: "module",
          });
        } catch (error) {
          worker = null;
          reject(
            new Error(
              `No se pudo crear el Worker del motor: ${messageOf(error)}`,
            ),
          );
          return;
        }
        resolveInit = resolve;
        rejectInit = reject;
        worker.onmessage = onMessage;
        worker.onerror = onError;
        post({ type: "init", dataset: data.dataset, weather: data.weather });
      });
    },
    compute(query) {
      return new Promise<SimulationSnapshot>((resolve, reject) => {
        if (disposed || worker === null || !ready) {
          reject(new Error("El motor no está disponible."));
          return;
        }
        const id = nextId++;
        pending.set(id, { resolve, reject });
        post({ type: "compute", id, query });
      });
    },
    dispose() {
      disposed = true;
      const error = new Error("El Worker del motor fue liberado.");
      rejectInit?.(error);
      rejectInit = null;
      resolveInit = null;
      failAll(error);
      worker?.terminate();
      worker = null;
    },
  };
}

/** Runner en el hilo principal; cada cálculo se difiere con setTimeout(0). */
export function createInlineRunner(deps?: Partial<EngineDeps>): ComputeRunner {
  let simulator: EngineSimulator | null = null;
  let disposed = false;

  function defer<T>(task: () => T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        if (disposed) {
          reject(new Error("El motor fue liberado."));
          return;
        }
        try {
          resolve(task());
        } catch (error) {
          reject(error instanceof Error ? error : new Error(messageOf(error)));
        }
      }, 0);
    });
  }

  return {
    init(data) {
      return defer(() => {
        const ctx = createEngineContext(data.dataset, data.weather);
        simulator = createEngineSimulator(ctx, deps);
      });
    },
    compute(query) {
      return defer(() => {
        if (simulator === null) {
          throw new Error("El motor aún no está inicializado.");
        }
        return simulator.snapshot(query);
      });
    },
    dispose() {
      disposed = true;
      simulator = null;
    },
  };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((id, i) => id === sb[i]);
}

function sameQuery(a: SnapshotQuery, b: SnapshotQuery): boolean {
  return (
    a.scenario === b.scenario &&
    a.hour === b.hour &&
    a.k === b.k &&
    sameIds(a.blockedEdgeIds, b.blockedEdgeIds) &&
    routeSignature(a.route) === routeSignature(b.route)
  );
}

/** Alimentador con una sola Consulta en curso y política latest-wins. */
export function createEngineFeed(
  runner: ComputeRunner,
  initialSnapshot: SimulationSnapshot,
): SnapshotFeed {
  let state: FeedState = {
    snapshot: initialSnapshot,
    computing: false,
    error: null,
  };
  let latest: SnapshotQuery | null = null;
  let disposed = false;
  const listeners = new Set<() => void>();

  function publish(next: FeedState): void {
    state = next;
    for (const listener of [...listeners]) listener();
  }

  function launch(query: SnapshotQuery): void {
    if (!state.computing) publish({ ...state, computing: true, error: null });
    runner.compute(query).then(
      (snapshot) => {
        if (disposed) return;
        if (latest !== null && !sameQuery(latest, query)) {
          launch(latest);
          return;
        }
        publish({ snapshot, computing: false, error: null });
      },
      (reason: unknown) => {
        if (disposed) return;
        publish({
          snapshot: state.snapshot,
          computing: false,
          error: `No se pudo calcular la simulación: ${messageOf(reason)}`,
        });
      },
    );
  }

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
      latest = query;
      if (state.computing) return;
      launch(query);
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}
