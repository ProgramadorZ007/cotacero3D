import { useEffect, useRef, useState } from "react";
import { FIXTURE_EDGES } from "../../data/simulated/fixtures";
import { createSimulatedDataSource } from "../../data/simulated/simulatedDataSource";
import type {
  SimulationDataSource,
  SimulationSnapshot,
} from "../../data/simulated/types";
import {
  createEngineFeed,
  createInlineRunner,
  createWorkerRunner,
  type ComputeRunner,
} from "../../data/engine/engineFeed";
import { fetchJson, loadEngineData } from "../../data/engine/loadEngineData";
import { createSyncFeed } from "../../data/engine/syncFeed";
import type {
  RoadNetwork,
  SnapshotFeed,
  SnapshotQuery,
} from "../../data/engine/types";
import type { Building, HealthFacility } from "../../engine/index";
import { initialViewerState } from "./viewerState";

export type DataPhase = "cargando" | "motor" | "respaldo";

export interface EngineSession {
  phase: DataPhase;
  /** Aviso en español (carga fallida, cálculo fallido); null si no hay. */
  notice: string | null;
  feed: SnapshotFeed;
  network: RoadNetwork;
  /** Edificios reales de OSM del dataset (vacío en respaldo). */
  buildings: readonly Building[];
  /** Centros de salud de OSM del dataset (vacío en respaldo). */
  healthFacilities: readonly HealthFacility[];
}

/** Snapshot vacío mostrado mientras se cargan los datos. */
export const EMPTY_SNAPSHOT: SimulationSnapshot = {
  maxLevel: 1,
  ambulanceRoute: null,
  edgeLevels: new Map(),
  pumps: [],
  incidents: [],
  bulletins: [],
  indicators: [
    {
      id: "poblacion-conectada",
      before: 0,
      after: 0,
      max: 1,
      unit: "personas",
    },
    {
      id: "hospitales-accesibles",
      before: 0,
      after: 0,
      max: 1,
      unit: "hospitales",
    },
    { id: "vias-nivel-3", before: 0, after: 0, max: 1, unit: "vías" },
  ],
};

const EMPTY_NETWORK: RoadNetwork = {
  edges: [],
  edgeIds: new Set(),
  origin: "motor",
};

const emptySource: SimulationDataSource = {
  getSnapshot: () => EMPTY_SNAPSHOT,
};

const INITIAL_QUERY: SnapshotQuery = {
  scenario: initialViewerState.scenario,
  hour: initialViewerState.hour,
  k: initialViewerState.k,
  blockedEdgeIds: [],
};

const LOAD_FAILED_NOTICE =
  "No se pudieron cargar los datos del motor. Se muestran datos simulados de respaldo.";
const COMPUTE_FAILED_NOTICE =
  "El cálculo del motor falló. Se muestran datos simulados de respaldo.";

function loadingSession(): EngineSession {
  return {
    phase: "cargando",
    notice: null,
    feed: createSyncFeed(emptySource, INITIAL_QUERY),
    network: EMPTY_NETWORK,
    buildings: [],
    healthFacilities: [],
  };
}

function fallbackSession(notice: string): EngineSession {
  return {
    phase: "respaldo",
    notice,
    feed: createSyncFeed(createSimulatedDataSource(), INITIAL_QUERY),
    network: {
      edges: FIXTURE_EDGES,
      edgeIds: new Set(FIXTURE_EDGES.map((edge) => edge.id)),
      origin: "simulado",
    },
    buildings: [],
    healthFacilities: [],
  };
}

export function useEngineSession(): EngineSession {
  const [session, setSession] = useState<EngineSession>(loadingSession);
  const sessionRef = useRef<EngineSession>(session);
  const runnerRef = useRef<ComputeRunner | null>(null);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Carga de datos y creación del alimentador.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const loaded = await loadEngineData(fetchJson);
      if (cancelled) return;

      if (!loaded.ok) {
        const previous = sessionRef.current.feed;
        const next = fallbackSession(`${LOAD_FAILED_NOTICE} ${loaded.error}`);
        previous.dispose();
        setSession(next);
        return;
      }

      let runner: ComputeRunner = createWorkerRunner();
      try {
        await runner.init(loaded.value);
      } catch {
        runner.dispose();
        runner = createInlineRunner();
        try {
          await runner.init(loaded.value);
        } catch {
          runner.dispose();
          if (cancelled) return;
          const previous = sessionRef.current.feed;
          const next = fallbackSession(LOAD_FAILED_NOTICE);
          previous.dispose();
          setSession(next);
          return;
        }
      }
      if (cancelled) {
        runner.dispose();
        return;
      }

      const edges = loaded.value.dataset.graph.edges;
      const feed = createEngineFeed(runner, EMPTY_SNAPSHOT);
      runnerRef.current = runner;
      sessionRef.current.feed.dispose();
      setSession({
        phase: "motor",
        notice: null,
        feed,
        network: {
          edges,
          edgeIds: new Set(edges.map((edge) => edge.id)),
          origin: "motor",
        },
        buildings: loaded.value.dataset.buildings,
        healthFacilities: loaded.value.dataset.healthFacilities,
      });
      feed.request(INITIAL_QUERY);
    })();

    return () => {
      cancelled = true;
      runnerRef.current?.dispose();
      runnerRef.current = null;
      sessionRef.current.feed.dispose();
    };
  }, []);

  // Si el cálculo falla, se pasa a la Fuente_Simulada.
  const { phase, feed } = session;
  useEffect(() => {
    if (phase !== "motor") return;
    const check = (): void => {
      if (feed.getState().error === null) return;
      unsubscribe();
      feed.dispose();
      runnerRef.current?.dispose();
      runnerRef.current = null;
      setSession(fallbackSession(COMPUTE_FAILED_NOTICE));
    };
    const unsubscribe = feed.subscribe(check);
    return unsubscribe;
  }, [phase, feed]);

  return session;
}
