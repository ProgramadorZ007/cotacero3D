// Protocolo de mensajes entre el hilo principal y el Worker del Motor.
import type { DatasetBase, WeatherSeries } from "../../engine/index";
import type { SimulationSnapshot } from "../simulated/types";
import type { SnapshotQuery } from "./types";

export type ToWorker =
  | { type: "init"; dataset: DatasetBase; weather: WeatherSeries }
  | { type: "compute"; id: number; query: SnapshotQuery };

export type FromWorker =
  | { type: "ready" }
  | { type: "result"; id: number; snapshot: SimulationSnapshot }
  | { type: "failure"; id?: number; message: string };
