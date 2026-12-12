// Carcasa del Worker del Motor: delega todo el cálculo en funciones puras.
import { createEngineContext } from "./engineContext";
import { createEngineSimulator, type EngineSimulator } from "./engineDataSource";
import type { FromWorker, ToWorker } from "./workerProtocol";

/**
 * Interfaz mínima del ámbito del Worker. Se define localmente para no mezclar
 * la librería "WebWorker" con "DOM" en tsconfig.app.json.
 */
export interface WorkerScopeLike {
  postMessage(message: FromWorker): void;
  onmessage: ((event: { data: ToWorker }) => void) | null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Error desconocido en el cálculo del motor.";
}

/** Conecta el manejador de mensajes al ámbito dado y devuelve el manejador. */
export function attachEngineWorker(scope: WorkerScopeLike): (data: ToWorker) => void {
  let simulator: EngineSimulator | null = null;

  const handle = (data: ToWorker): void => {
    if (data.type === "init") {
      try {
        const ctx = createEngineContext(data.dataset, data.weather);
        simulator = createEngineSimulator(ctx);
        scope.postMessage({ type: "ready" });
      } catch (error) {
        simulator = null;
        scope.postMessage({
          type: "failure",
          message: `No se pudo inicializar el motor: ${messageOf(error)}`,
        });
      }
      return;
    }

    if (simulator === null) {
      scope.postMessage({
        type: "failure",
        id: data.id,
        message: "El motor aún no está inicializado.",
      });
      return;
    }
    try {
      scope.postMessage({ type: "result", id: data.id, snapshot: simulator.snapshot(data.query) });
    } catch (error) {
      scope.postMessage({
        type: "failure",
        id: data.id,
        message: `No se pudo calcular la simulación: ${messageOf(error)}`,
      });
    }
  };

  scope.onmessage = (event) => handle(event.data);
  return handle;
}

// Solo se instala dentro de un Worker (sin `document`, con `postMessage` global).
if (typeof globalThis !== "undefined" && !("document" in globalThis) && "postMessage" in globalThis) {
  attachEngineWorker(globalThis as unknown as WorkerScopeLike);
}
