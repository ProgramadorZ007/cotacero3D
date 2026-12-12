# Documento de Diseño: Integración del Motor (04-integracion-motor)

## Overview

Este diseño conecta el motor real (`src/engine/`) con el visor y el HUD del spec 02 y con los módulos de triaje y alertas del spec 03. El HUD ya consume una interfaz `SimulationDataSource`; este spec añade una segunda implementación que calcula con el Motor y el cambio de la UI se limita a lo que el Motor aporta y la UI aún no mostraba (tramos, ruta y motobombas en el mapa, estados de carga).

Decisiones principales:

1. **`Fuente_Motor` con el mismo contrato.** `createEngineDataSource(ctx, deps)` devuelve un `SimulationDataSource`. Es una función pura y determinista sobre un `Contexto_Motor`. Los paneles siguen leyendo `useSnapshot()`.
2. **El contrato del Snapshot crece de forma aditiva.** Se añade `edgeLevels` (tramos en Nivel 2 o 3) y `ambulanceDestinationName`. El Snapshot del spec 02 no traía niveles por tramo, así que el mapa no podía dibujar vías. La `Fuente_Simulada` también rellena `edgeLevels`.
3. **El Motor calcula en un Web Worker.** La medición (ver abajo) muestra que `optimizePumps` tarda hasta 2,4 s, diez veces el presupuesto de 200 ms del spec 02. Se justifica el Worker. El núcleo de cálculo sigue siendo una función síncrona y pura, de modo que el Worker es una carcasa fina y las pruebas no necesitan Worker.
4. **El plan de motobombas se calcula una vez con K = 10 y se recorta a K.** El optimizador es voraz y determinista: las primeras K colocaciones de K = 10 son las de K. Mover el control K cuesta milisegundos. La suposición se verifica con una propiedad basada en modelo contra `optimizePumps` directo.
5. **Escenarios.** `pronostico-48h` usa la serie real de Open-Meteo. Los otros dos usan series sintéticas deterministas, porque la caché real suma 4,7 mm en 48 h y no inunda nada (medido).
6. **Sin cambios en `src/engine/`.** Toda la integración usa la API pública existente. No se necesita ninguna adición.
7. **Respaldo.** Si la carga o el cálculo fallan, el Visor vuelve a la `Fuente_Simulada` y lo dice en la Barra_Superior.

### Mediciones que informan el diseño

Medidas en Node 22 con el `chiclayo-base.json` real (1341 nodos, 1666 tramos, 3752 celdas, 2074 edificios, 30 establecimientos de salud; 457 celdas tienen tramos). Cifras aproximadas, en una sola máquina de desarrollo.

| Operación                                                                            | Resultado medido                                                          |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Parseo del JSON de 1,5 MB                                                            | decenas de ms                                                             |
| `deriveDemand` (24 nodos de salud, 393 nodos con población, 8328 personas estimadas) | 194 ms, una sola vez                                                      |
| `simulateFlood` sobre la grilla completa                                             | 0,2 a 10 ms                                                               |
| `findSafeRoute` con `targets` (búsqueda completa)                                    | 1,4 ms                                                                    |
| `optimizePumps(K=10)`, pronóstico real (sin inundación)                              | 33 ms                                                                     |
| `optimizePumps(K=10)`, tormenta leve (108 tramos en Nivel 2)                         | 186 ms                                                                    |
| `optimizePumps(K=10)`, tormenta fuerte (284 en Nivel 2, 202 en Nivel 3)              | 762 ms                                                                    |
| `optimizePumps(K=10)`, inundación amplia (1221 en Nivel 2, 445 en Nivel 3)           | 2406 ms                                                                   |
| Serie real de Open-Meteo (48 h)                                                      | 4,7 mm en total, máximo 0,7 mm/h: todos los tramos en Nivel 1             |
| Población conectada con centros de salud sin inundación                              | 3464 de 8328 (el grafo tiene componentes sin salida a un centro de salud) |

Consecuencias:

- Calcular en el hilo principal bloquearía la pantalla hasta 2,4 s al mover la hora. Se usa Worker.
- Mover K no puede repetir el optimizador (K × candidatos × Dijkstra completo). El plan se cachea.
- El máximo de "población conectada" no es la población total (8328) sino la conectable en condiciones normales (3464). Usar el total mostraría un "Antes" bajo incluso sin lluvia, lo que sería engañoso.
- El pronóstico real es seco. Con él, el HUD mostrará Nivel 1 en toda la ciudad. Es el resultado honesto de los datos; se registra como pregunta abierta.

### Hallazgos de la lectura del código

- `simulateFlood` modela el pico acumulado de almacenamiento sobre toda la serie, no la profundidad en cada hora. Para la hora h se pasa solo el prefijo de `h + 1` horas. El nivel mostrado es, por tanto, "nivel máximo estimado alcanzado hasta esa hora" y nunca baja. Es una limitación del Motor, no se oculta (Req. 11.5).
- `optimizePumps` y `findSafeRoute` aceptan `blockedEdgeIds`, así que los reportes del triaje entran sin tocar el Motor.
- `getRoutingNet` del Motor cachea el grafo indexado en un `WeakMap`. La referencia al `RoadGraph` debe mantenerse estable entre Consultas.
- `ViewerContext.reportBlockedEdgeIds` existe, pero solo se escribe cuando el operador confirma o reinicia en `OperatorTriageQueue`. Los reportes ya guardados en `localStorage` y los que llegan por la nube no actualizan el valor. Este spec lo corrige con un hook que escucha el almacén.
- `IncidentsTab` pasa `FIXTURE_EDGES` al triaje; con el grafo real los identificadores `osm-w-…` de `chiclayoLocations.ts` no existen. `getEdgesWithinRadius` ya ignora esos respaldos cuando recibe tramos reales, y el filtro de la Red_Vial descarta los ids desconocidos.

## Architecture

```mermaid
flowchart TD
    subgraph pub[public/data]
        DS[(chiclayo-base.json)]
        WX[(open-meteo-cache.json)]
    end
    subgraph pure[src/data/engine - TypeScript puro]
        LOAD[loadEngineData]
        CTX[createEngineContext]
        SCEN[scenarios: climateFor]
        PLAN[pumpPlan + caché LRU]
        SNAP[engineDataSource: getSnapshot]
        FEED[engineFeed: latest-wins]
        SYNC[syncFeed]
        PROTO[workerProtocol]
        WORK[engine.worker]
    end
    ENG[src/engine/index.ts API pública]
    SIMU[src/data/simulated Fuente_Simulada]
    subgraph ui[src/ui y src/features]
        SES[useEngineSession]
        VP[ViewerProvider]
        HUD[TopBar, RoutesTab, PumpsTab, IncidentsTab]
        MAP[useEngineLayers + MapLegend]
        TRI[features/triaje store]
        BLK[useReportBlockedEdges]
    end

    DS --> LOAD
    WX --> LOAD
    LOAD --> SES
    SES -->|init datos| FEED
    FEED -->|postMessage| WORK
    WORK --> CTX --> SNAP
    SCEN --> SNAP
    PLAN --> SNAP
    SNAP --> ENG
    SNAP -->|SimulationSnapshot| FEED
    SIMU --> SYNC
    SES -->|respaldo| SYNC
    FEED --> VP
    SYNC --> VP
    VP --> HUD
    VP --> MAP
    TRI --> BLK -->|reportBlockedEdgeIds| VP
    VP -->|Consulta con Bloqueos_Reporte| FEED
```

La regla de dependencias del spec 02 se mantiene: `ui → data/engine → types`. `src/data/engine/` importa de `src/engine/index.ts` y de `src/data/simulated/types.ts`; no importa React ni MapLibre.

### Flujo de una Consulta

```mermaid
sequenceDiagram
    participant U as Usuario
    participant P as ViewerProvider
    participant F as Alimentador (engineFeed)
    participant W as Calculador (Worker)
    participant H as HUD y mapa
    U->>P: mueve hora, K o escenario
    P->>F: request(Consulta)
    F-->>H: computing = true (Snapshot anterior se conserva)
    F->>W: compute(id, Consulta)
    Note over F: Si llega otra Consulta, se guarda solo la última
    W->>W: climateFor, simulateFlood, plan en caché o optimizePumps, ruta, indicadores
    W-->>F: result(id, Snapshot)
    F->>F: descarta si id no es el último solicitado
    F-->>H: Snapshot nuevo, computing = false
```

### Estados de datos

```mermaid
stateDiagram-v2
    [*] --> cargando
    cargando --> motor : dataset y clima válidos
    cargando --> respaldo : red, validación o tiempo agotado
    motor --> respaldo : el cálculo lanza un error
    motor --> motor : Consultas
    respaldo --> respaldo : Fuente_Simulada síncrona
```

### Estructura de carpetas

```
src/
  data/
    simulated/types.ts              + edgeLevels, ambulanceDestinationName
    simulated/simulatedDataSource.ts + edgeLevels
    engine/
      types.ts                      SnapshotQuery, EngineContext, SnapshotFeed, FeedState, RoadNetwork
      loadEngineData.ts             fetch + loadDataset + parseWeatherCache (Result)
      engineContext.ts              createEngineContext
      network.ts                    RoadNetwork y projectBlockedEdges
      scenarios.ts                  climateFor y constantes de escenarios sintéticos
      pumpPlan.ts                   plan, firma, caché LRU, cobertura, PumpPlacement
      edgeLevels.ts                 niveles por tramo con celdas drenadas
      indicators.ts                 tres indicadores Antes/Después
      ambulanceRoute.ts             ruta y Hospital_Destino
      bulletins.ts                  boletines desde edgeLevels
      engineDataSource.ts           createEngineDataSource (ensambla todo)
      syncFeed.ts                   SnapshotFeed síncrono para la Fuente_Simulada
      workerProtocol.ts             tipos de mensajes
      engine.worker.ts              carcasa del Worker
      engineFeed.ts                 SnapshotFeed asíncrono (Worker o hilo principal)
      testing/miniDataset.ts        Dataset_Base pequeño para pruebas
  ui/
    state/ViewerProvider.tsx        recibe session: { feed, network, phase, notice }
    state/useEngineSession.ts       carga datos, crea el feed, decide motor o respaldo
    state/useReportBlockedEdges.ts  almacén de triaje → reportBlockedEdgeIds
    map/roadLayers.ts               GeoJSON y expresiones de estilo (puro)
    map/useEngineLayers.ts          fuentes y capas de MapLibre
    map/MapLegend.tsx               Leyenda
```

## Components and Interfaces

### Cambios aditivos en el contrato del Snapshot

```ts
// src/data/simulated/types.ts (aditivo)
export interface SimulationSnapshot {
  // ...campos existentes sin cambios...
  /**
   * Nivel estimado por tramo, solo para Nivel 2 y 3 (ausente = Nivel 1),
   * con las K motobombas desplegadas. Con K = 0 es la inundación pura.
   */
  edgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  /** Nombre del hospital destino de la ruta de ambulancia. */
  ambulanceDestinationName?: string;
}
```

`maxLevel` es el máximo de la inundación sin motobombas (estado del escenario), de modo que `maxLevel` es mayor o igual que cualquier valor de `edgeLevels`. Los mapas de niveles se envían entre el Worker y el hilo principal con `postMessage`; `Map` se clona de forma nativa.

### Tipos del módulo

```ts
// src/data/engine/types.ts
export interface SnapshotQuery {
  scenario: ScenarioId;
  hour: number; // entero 0..48 (se normaliza)
  k: number; // entero 0..10 (se normaliza)
  blockedEdgeIds: readonly EdgeId[]; // Bloqueos_Reporte, ya filtrados a la Red_Vial
}

export interface RoadNetwork {
  edges: readonly RoadEdge[];
  edgeIds: ReadonlySet<EdgeId>;
  origin: "motor" | "simulado";
}

export interface EngineContext {
  dataset: DatasetBase;
  weather: WeatherSeries;
  network: RoadNetwork;
  demand: Demand; // deriveDemand, una sola vez
  baseNodeId: NodeId; // Base_Operativa
  hospitals: readonly { facility: HealthFacility; nodeId: NodeId }[];
  /** Referencias en condiciones normales (todas las celdas en Nivel 1, sin bloqueos). */
  baseline: {
    connectedPopulation: number;
    reachableHospitals: number;
    edgeCount: number;
  };
  /** Ids de celdas que tienen al menos un tramo (firma del plan). */
  routedCellIds: readonly CellId[];
}

export interface FeedState {
  snapshot: SimulationSnapshot;
  computing: boolean;
  /** Mensaje en español si el cálculo falló; null en caso contrario. */
  error: string | null;
}

export interface SnapshotFeed {
  getState(): FeedState; // referencia estable mientras no cambie
  subscribe(listener: () => void): () => void;
  request(query: SnapshotQuery): void;
  dispose(): void;
}

/** Dependencias inyectables para pruebas (contador de invocaciones del optimizador). */
export interface EngineDeps {
  optimizePumps: typeof optimizePumps;
  maxPlanCacheEntries: number; // 32 por defecto
}
```

### Carga de datos (Req. 1)

```ts
// src/data/engine/loadEngineData.ts
export const LOAD_TIMEOUT_MS = 20_000;
export const DATASET_URL = "/data/chiclayo-base.json";
export const WEATHER_URL = "/data/open-meteo-cache.json";

export type FetchJson = (url: string, signal: AbortSignal) => Promise<unknown>;

export interface LoadedEngineData {
  dataset: DatasetBase;
  weather: WeatherSeries;
}

export function loadEngineData(
  fetchJson: FetchJson,
  timeoutMs?: number,
): Promise<Result<LoadedEngineData, string>>; // el error es un mensaje en español de una línea
```

- Lanza ambas solicitudes con `Promise.all` y un único `AbortController`; el temporizador aborta a los 20 s.
- `fetchJson` por defecto envuelve `fetch`, comprueba `response.ok` y `response.json()`. Se inyecta en las pruebas.
- Un error de red, un estado HTTP no exitoso, un JSON inválido, un `loadDataset` con error (`INVALID_DATASET`: se informa `field` y `reason`) o un `parseWeatherCache` con error (`INVALID_WEATHER`: se informa `reason`) se convierten en `err("…")`. Nada se lanza hacia fuera.
- No se añade un parser propio: el round trip del dataset ya lo cubre el spec 01 (`serializeDataset` y `loadDataset`).

### Mapeo de escenario y hora al clima (Req. 3)

```ts
// src/data/engine/scenarios.ts
export const DRAINAGE_MM_H = 1;
export const SERIES_HOURS = 49; // horas 0..48

export function climateFor(
  scenario: ScenarioId,
  hour: number,
  weather: WeatherSeries,
): ClimateScenario;
```

La hora se normaliza a un entero entre 0 y 48. `n = hora + 1` es la cantidad de horas del prefijo.

| Escenario           | `precipitationMm[h]`                                      | `saturation[h]`         |
| ------------------- | --------------------------------------------------------- | ----------------------- |
| `pronostico-48h`    | `weather.precipitationMm[h]`, para `h < min(n, longitud)` | `weather.saturation[h]` |
| `tormenta-moderada` | `12 · exp(−((h − 14) / 5)²)`                              | `0,75`                  |
| `nino-costero`      | `10 · exp(−((h − 30) / 12)²)`                             | `0,60 + 0,35 · h / 48`  |

`drainageMmH = 1` en los tres. Las curvas gaussianas siguen la forma de las curvas del spec 02 (tormenta con pico en la hora 14, evento prolongado con pico tardío). Los valores iniciales salen de la medición (una tormenta de 10 mm/h pico llega a 108 tramos en Nivel 2; una de 20 mm/h, a 284 en Nivel 2 y 202 en Nivel 3). La tarea de calibración ajusta las constantes con el Dataset_Base real hasta cumplir los criterios 3.6 a 3.8; las constantes viven en un solo objeto exportado para que el ajuste no toque la lógica.

Como cada serie de la hora h es el prefijo de la de la hora h + 1, el almacenamiento acumulado y su pico no decrecen, y el nivel de cada celda es monótono en la hora (Req. 3.4, 3.5).

### Contexto del Motor (Req. 8.2)

`createEngineContext(dataset, weather, network?)` calcula una sola vez:

1. `network`: tramos de `dataset.graph.edges` con su conjunto de ids.
2. `demand = deriveDemand(dataset)`.
3. `baseNodeId = nearestNode(indexGraph(graph), BASE_OPERATIVA).id`, con `BASE_OPERATIVA = [-79.8409, -6.7714]` (el centro del visor).
4. `hospitals`: establecimientos con `kind === 'hospital'` y su nodo más cercano. Si no hay ninguno, todos los establecimientos de salud (Req. 6.5).
5. `baseline`:
   - `connectedPopulation = optimizePumps({ cellLevels: ∅, blockedEdgeIds: ∅, pumpCount: 0 }).before.estimatedConnectedPopulation`.
   - `reachableHospitals` con `findSafeRoute` y `targets` desde `baseNodeId`, con todas las celdas en Nivel 1.
   - `edgeCount = network.edges.length`.
6. `routedCellIds`: celdas distintas con `cellId` en algún tramo, ordenadas (457 en el dataset real).

### Plan de motobombas (Req. 4)

```ts
// src/data/engine/pumpPlan.ts
export interface PumpPlan {
  result: PumpOptimizationResult; // pumpCount = MAX_PUMPS
}

/** Firma de la entrada del optimizador: niveles de las celdas con tramos + bloqueos. */
export function planSignature(
  routedCellIds: readonly CellId[],
  levels: ReadonlyMap<CellId, FloodLevel>,
  blockedEdgeIds: readonly EdgeId[],
): string;

export function createPlanCache(maxEntries: number): {
  get(signature: string): PumpPlan | undefined;
  set(signature: string, plan: PumpPlan): void; // LRU
  size(): number;
};

export function drainCells(
  levels: ReadonlyMap<CellId, FloodLevel>,
  placements: readonly PumpRankEntry[],
  k: number,
): Map<CellId, FloodLevel>; // las K primeras celdas pasan a Nivel 1

export function toPumpPlacements(
  placements: readonly PumpRankEntry[],
  k: number,
  ctx: EngineContext,
): PumpPlacement[];
```

Algoritmo de `getPlan`:

1. `levels = cellLevelsFromGrid(floodedGrid)` y se calcula `planSignature`. La firma solo mira las celdas con tramos, porque `optimizePumps` solo considera esas celdas como candidatas (`edgeCountByCell.has(id)`) y solo ellas cambian el costo de una arista.
2. Si la firma está en caché, se devuelve el plan. Dos horas con la misma firma comparten plan (Req. 4.4). Esto cubre las primeras horas de cada escenario, donde todo es Nivel 1.
3. Si no, `optimizePumps({ graph, cellLevels: levels, blockedEdgeIds, healthCenterNodeIds, populationNodes, pumpCount: MAX_PUMPS })` y se guarda. Un `Err` del Motor se convierte en `Error` con mensaje en español (Req. 2.9).

Derivación para K: `placements.slice(0, K)`. Es válida porque el optimizador es voraz y determinista (candidatos ordenados, desempates fijos) y la colocación de un paso solo depende de los pasos anteriores. La propiedad 5 lo comprueba contra `optimizePumps` con `pumpCount = K`.

`toPumpPlacements` asigna: `id = "pump-" + rank`, `position` = centro de la celda en la grilla, `nodeId` = `nearestNode` a ese centro, `radiusM = grid.cellSizeM / 2`, `expectedLevelReduction = levelBefore − 1` (Nivel 3 a 1 reduce 2; Nivel 2 a 1 reduce 1), `coveredCellIds = [cellId]` y `active = true`. `PumpsTab` no cambia salvo la nota del Req. 4.7.

### Niveles por tramo e indicadores

```ts
// src/data/engine/edgeLevels.ts
export interface FloodState {
  grid: Grid; // simulateFlood
  levels: Map<CellId, FloodLevel>; // niveles de celda del escenario
}
export function edgeLevelsFor(
  graph: RoadGraph,
  grid: Grid,
  levels: ReadonlyMap<CellId, FloodLevel>,
): { levelByEdge: Map<EdgeId, FloodLevel>; sparse: Map<EdgeId, FloodLevel> };
```

Para evitar duplicar la regla de vinculación celda-tramo se usa `applyFloodToGraph(graph, gridConLosNivelesDados)`, que ya implementa "nivel del tramo = nivel de su celda; Nivel 1 si no tiene celda". Para el estado con K motobombas se construye una grilla con las celdas drenadas en `level: 1` (copia de 3752 celdas, menos de 1 ms) y se aplica de nuevo. `sparse` conserva solo Nivel 2 y 3.

```ts
// src/data/engine/indicators.ts
export function buildIndicators(args: {
  ctx: EngineContext;
  plan: PumpPlan;
  k: number;
  beforeLevels: ReadonlyMap<CellId, FloodLevel>;
  afterLevels: ReadonlyMap<CellId, FloodLevel>;
  beforeEdgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  afterEdgeLevels: ReadonlyMap<EdgeId, FloodLevel>;
  blockedEdgeIds: ReadonlySet<EdgeId>;
}): SimulationSnapshot["indicators"];
```

| Indicador                            | Antes                                                             | Después (K)                                                                                                                 | Máximo                             |
| ------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `poblacion-conectada` (personas)     | `plan.result.before.estimatedConnectedPopulation`                 | `before + plan.result.placements[K−1].cumulativeEstimatedReconnectedPopulation` (o `before` si K = 0 o no hay colocaciones) | `ctx.baseline.connectedPopulation` |
| `hospitales-accesibles` (hospitales) | hospitales con nodo alcanzable desde la base con `beforeLevels`   | ídem con `afterLevels`                                                                                                      | `ctx.baseline.reachableHospitals`  |
| `vias-nivel-3` (vías)                | tramos en Nivel 3 de `beforeEdgeLevels` unidos a `blockedEdgeIds` | ídem con `afterEdgeLevels`                                                                                                  | `ctx.baseline.edgeCount`           |

- Con K ≥ cantidad de colocaciones, "Después" usa la última acumulada. Todos los valores se acotan con `min(max, max(0, …))` y se redondean a entero.
- La población "Después" no necesita volver a buscar: el optimizador ya calculó la reconexión acumulada de cada paso con su propio estado.
- Hospitales: `findSafeRoute` con `targets.healthCenterNodeIds` es una búsqueda completa y devuelve en `isolated` los nodos inalcanzables. Se cuentan los hospitales cuyo nodo no está aislado. Se usa la definición "alcanzable desde la Base_Operativa" (y no la del optimizador, `estimatedReachableHealthCenters`) porque esa cifra existe solo para K = 10 y para centros de salud en general, no para cada K ni para hospitales.
- `vias-nivel-3` cuenta tramos dirigidos del grafo (1666), y se presenta con la unidad "vías" del contrato existente.

### Ruta de ambulancia (Req. 6)

```ts
// src/data/engine/ambulanceRoute.ts
export function buildAmbulanceRoute(args: {
  ctx: EngineContext;
  afterLevels: ReadonlyMap<CellId, FloodLevel>;
  blockedEdgeIds: ReadonlySet<EdgeId>;
}): {
  route: RouteResult | null;
  destinationName?: string;
  reachableHospitalCount: number;
};
```

1. Para cada hospital único por nodo se llama `findSafeRoute({ origin: baseNodeId, destination, cellLevels: afterLevels, blockedEdgeIds, profile: 'ambulance' })`. Solo la primera llamada lleva `targets`, lo que da `reachableHospitalCount` con el mismo cálculo (una búsqueda completa y siete búsquedas con parada anticipada).
2. Se elige la ruta con `found` y menor `estimatedTimeS`; desempate por menor id de nodo destino.
3. Si ninguna se halla: `found: false` con listas vacías y destino en el hospital más cercano en línea recta (`haversineM`). Sin hospitales: `route: null`.
4. El resultado es un `SafeRoute`, asignable a `RouteResult`. La distancia y el tiempo se muestran como "estimada" y "estimado" (RoutesTab ya lo hace). El tiempo en segundos del Motor es estimado; se redondea en la UI.

La ruta usa los niveles con K motobombas desplegadas, igual que `edgeLevels`: el mapa y la ruta muestran el mismo estado "con recursos desplegados".

### Boletines (Req. 7)

`buildBulletins(ctx, edgeLevels, hour, baseMs)`:

1. Agrupa los tramos de `edgeLevels` por `edge.name` (se omiten los sin nombre).
2. Por nombre: nivel máximo y el primer id de tramo (orden por id) con ese nivel.
3. Mensaje: Nivel 3, "Vía bloqueada por anegamiento estimado. Use rutas alternas."; Nivel 2, "Anegamiento moderado estimado. Circule con precaución."
4. Orden: nivel descendente y luego nombre; máximo 12.
5. `id = "bol-" + slug(nombre)`, único porque los nombres son únicos por construcción.
6. `issuedAt = new Date(baseMs + hora · 3 600 000).toISOString()`, con `baseMs = Date.parse(weather.times[0] + "Z")`, o `Date.parse(dataset.generatedAt)` si el primero no es válido. No se usa el reloj del sistema.

`AlertsTab` no cambia: sigue mostrando los boletines del Snapshot en Vista Ciudadano y el `AlertDispatcher` del spec 03 en Vista Operador.

### Ensamblaje de la Fuente_Motor

```ts
// src/data/engine/engineDataSource.ts
export interface EngineSimulator {
  snapshot(query: SnapshotQuery): SimulationSnapshot;
}
export function createEngineSimulator(
  ctx: EngineContext,
  deps?: Partial<EngineDeps>,
): EngineSimulator;
export function createEngineDataSource(
  simulator: EngineSimulator,
  blockedEdgeIds?: readonly EdgeId[],
): SimulationDataSource;
```

`snapshot(query)`:

1. Normaliza `hour` y `k`. Calcula `climateFor` y `simulateFlood(ctx.dataset.grid, climate)`. Un `Err` lanza un `Error` en español.
2. `beforeLevels = cellLevelsFromGrid(flood)`; `beforeEdges = edgeLevelsFor(...)`.
3. `plan = getPlan(...)`, con caché por firma.
4. `afterLevels = drainCells(beforeLevels, placements, K)`; `afterEdges = edgeLevelsFor(...)`.
5. `route = buildAmbulanceRoute(...)`; `indicators = buildIndicators(...)`; `pumps = toPumpPlacements(...)`; `bulletins = buildBulletins(...)`.
6. `maxLevel = blockedEdgeIds.length > 0 ? 3 : max(beforeEdges)`. `incidents = []`.
7. Un caché de 16 Snapshots por clave `(escenario, hora, K, firma de bloqueos)` evita repetir el trabajo cuando el usuario vuelve a un valor reciente. Los Snapshots son inmutables.

`createEngineDataSource(simulator, blocked)` es el adaptador al contrato `SimulationDataSource`, que no tiene parámetro de bloqueos. El Alimentador usa directamente `simulator.snapshot(query)`.

### Alimentadores (Req. 8)

```ts
// src/data/engine/syncFeed.ts
export function createSyncFeed(
  source: SimulationDataSource,
  initial: SnapshotQuery,
): SnapshotFeed;
```

Calcula de forma síncrona en `request`, deja `computing` en falso y publica un nuevo estado solo cuando el Snapshot cambia. Lo usan la `Fuente_Simulada` y las pruebas de UI.

```ts
// src/data/engine/engineFeed.ts
export interface ComputeRunner {
  init(data: LoadedEngineData): Promise<void>;
  compute(query: SnapshotQuery): Promise<SimulationSnapshot>;
  dispose(): void;
}
export function createWorkerRunner(): ComputeRunner; // new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
export function createInlineRunner(deps?: Partial<EngineDeps>): ComputeRunner; // hilo principal, asíncrono con setTimeout(0)
export function createEngineFeed(
  runner: ComputeRunner,
  initialSnapshot: SimulationSnapshot,
): SnapshotFeed;
```

Reglas de `createEngineFeed`:

- **Una Consulta en curso.** `request(q)` guarda `latest = q`. Si no hay cálculo en curso, lanza `runner.compute(q)` y marca `computing = true`. Si lo hay, solo actualiza `latest`.
- **Latest-wins.** Al terminar un cálculo, si `latest` es otra Consulta (comparación por valor), publica el resultado solo si era la última; en caso contrario descarta el resultado y lanza `latest` (Req. 8.4, 8.5). Cuando la Consulta terminada es la última, publica y pone `computing = false`.
- **Snapshot vigente.** Mientras calcula, `getState().snapshot` no cambia (Req. 8.3).
- **Error.** Un rechazo de `compute` publica `error` con un mensaje en español. `useEngineSession` observa el error y pasa a "respaldo" (Req. 8.7).
- **Respaldo del Worker.** `createWorkerRunner` rechaza `init` si el `Worker` no se puede crear o emite `error` antes de `ready`. `useEngineSession` entonces usa `createInlineRunner` (Req. 8.6).

```ts
// src/data/engine/workerProtocol.ts
export type ToWorker =
  | { type: "init"; dataset: DatasetBase; weather: WeatherSeries }
  | { type: "compute"; id: number; query: SnapshotQuery };
export type FromWorker =
  | { type: "ready" }
  | { type: "result"; id: number; snapshot: SimulationSnapshot }
  | { type: "failure"; id?: number; message: string };
```

`engine.worker.ts` define una interfaz mínima local del ámbito del Worker (`postMessage` y `onmessage`) para no mezclar la librería "WebWorker" con la "DOM" del `tsconfig.app.json`. Al recibir `init`, crea el `EngineContext` y el simulador y responde `ready`. Al recibir `compute`, responde `result` o `failure`. Los datos viajan por clonado estructurado, una sola vez.

El hilo principal ya tiene el Dataset_Base validado (lo necesita para la Red_Vial y el triaje). Enviarlo al Worker cuesta un clonado de unos pocos MB, una vez; es más simple que cargar y validar dos veces y garantiza que ambos usen la misma versión.

El Worker se genera con Vite en `npm run dev` y `npm run build`. Si el formato `iife` por defecto de los Workers no admite `type: 'module'` en la compilación, la tarea de verificación final fija `worker.format: 'es'` en `vite.config.ts`.

### Sesión de datos y ViewerProvider (UI)

```ts
// src/ui/state/useEngineSession.ts
export type DataPhase = "cargando" | "motor" | "respaldo";
export interface EngineSession {
  phase: DataPhase;
  notice: string | null; // aviso en español (carga fallida, cálculo fallido)
  feed: SnapshotFeed;
  network: RoadNetwork;
}
export function useEngineSession(): EngineSession;
```

- Estado inicial `cargando`: `network` vacío, `feed` con un Snapshot vacío (`EMPTY_SNAPSHOT`: `maxLevel` 1, sin ruta, sin motobombas, indicadores en 0 con `max` 1, `edgeLevels` vacío).
- Al terminar `loadEngineData`: si `ok`, crea el `runner` (Worker, o inline si falla), hace `init`, crea `createEngineFeed(...)` y pasa a `motor`. Si `err`, crea `createSyncFeed(createSimulatedDataSource(), …)`, `network` con `FIXTURE_EDGES` y pasa a `respaldo` con `notice`.
- Un efecto observa `feed.getState().error` y, si aparece, hace `dispose` y cambia a `respaldo`.
- El `cleanup` hace `dispose` del runner y del feed y aborta la carga pendiente.

`ViewerProvider` pasa de recibir `dataSource` a recibir `session`. Su contexto añade `network`, `phase`, `notice` y `computing`. El snapshot se lee con `useSyncExternalStore(feed.subscribe, feed.getState)`. Un efecto llama a `feed.request({ scenario, hour, k, blockedEdgeIds: reportBlockedEdgeIds })` cuando cambia cualquiera de ellos. `setReportBlockedEdgeIds` compara por contenido y no actualiza si el arreglo es igual, para no generar Consultas redundantes. `useSnapshot()` sigue devolviendo un `SimulationSnapshot`, así que los componentes que lo usan no cambian.

### Triaje (Req. 10)

```ts
// src/ui/state/useReportBlockedEdges.ts
export function useReportBlockedEdges(): void; // dentro de ViewerProvider
// src/data/engine/network.ts
export function projectBlockedEdges(
  ids: readonly EdgeId[],
  network: RoadNetwork,
): EdgeId[];
```

- `useReportBlockedEdges` se suscribe al almacén de triaje (`useTriajeStore`), calcula `blockedEdgeIds(reports, network.edges)` (función pura del spec 03), la proyecta con `projectBlockedEdges` (subconjunto de la Red_Vial, ordenado, sin duplicados) y llama a `setReportBlockedEdgeIds`. Así quedan cubiertos los reportes guardados en `localStorage`, los remotos y el reinicio de demostración (Req. 10.2, 10.3).
- `IncidentsTab` usa `network.edges` en lugar de `FIXTURE_EDGES`. `onReportsChanged` se conserva y ya no es la única vía.
- `getEdgesWithinRadius` recorre los 1666 tramos por cada evaluación. `CitizenReportForm` lo evalúa en cada render; con 1666 tramos el costo estimado es de unos pocos cientos de microsegundos, y una tarea mide y memoiza con `useMemo` solo si supera 2 ms.
- Solo los reportes CONFIRMADOS en Nivel 3 bloquean (lo hace `blockedEdgeIds`); PENDIENTE y DESCARTADO no (Req. 10.9).

### Capas del mapa (Req. 9)

```ts
// src/ui/map/roadLayers.ts   (puro; solo tipos GeoJSON)
export const ROADS_SOURCE_ID = "vias";
export function roadsFeatureCollection(
  edges: readonly RoadEdge[],
): FeatureCollection<LineString, { id: string }>;
export function routeFeatureCollection(
  route: RouteResult | null,
): FeatureCollection<LineString>;
export function pumpsFeatureCollection(
  pumps: readonly PumpPlacement[],
): FeatureCollection<Point, { rank: number }>;
export function blockedFeatureCollection(
  edges: readonly RoadEdge[],
  ids: readonly EdgeId[],
): FeatureCollection<LineString>;
export function diffEdgeLevels(
  prev: ReadonlyMap<EdgeId, FloodLevel>,
  next: ReadonlyMap<EdgeId, FloodLevel>,
): Array<[EdgeId, FloodLevel]>;
export const roadColorExpr: ExpressionSpecification; // usa ['feature-state', 'level']
```

`useEngineLayers(result)` (en `src/ui/map/`, junto a `useBuildingsLayer`) añade, tras `load`:

| Capa               | Tipo                | Fuente                                 | Estilo                                                                                                   |
| ------------------ | ------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `vias-nivel`       | `line`              | `vias` (GeoJSON con `promoteId: 'id'`) | color por `feature-state.level` (Emerald, Amber, Crimson); opacidad 0,35 / 0,9 / 1; ancho 1,5 / 3 / 4 px |
| `bloqueos-reporte` | `line`              | `bloqueos`                             | Crimson, `line-dasharray [2, 2]`, ancho 5 px                                                             |
| `ruta-ambulancia`  | `line`              | `ruta`                                 | `#06B6D4`, ancho 5 px                                                                                    |
| `motobombas`       | `circle` y `symbol` | `motobombas`                           | círculo `#06B6D4`; número de ranking con `text-field`                                                    |

- **Actualización de niveles.** Se usa `map.setFeatureState({ source: 'vias', id }, { level })` solo para los tramos que cambiaron respecto al Snapshot anterior (`diffEdgeLevels`). Con 1666 tramos, un cambio completo son 1666 llamadas baratas, sin re-teselado. La alternativa, reemplazar la fuente con `setData`, reconstruye los mosaicos en el worker de MapLibre en cada Consulta.
- **Ruta, motobombas y bloqueos** son fuentes pequeñas y se actualizan con `setData`.
- **Fuente_Simulada.** La misma capa dibuja los tramos de ejemplo; basta con que `network.edges` sean los fixtures.
- **Orden.** Las capas se añaden después de la Capa_Edificios y no la modifican (Req. 9.11).
- `MapLegend` (en `MapCanvas`) usa `FloatingPanel` y `levelPresentation` para los textos "Nivel 1/2/3" con sus colores, más los símbolos de ruta y motobombas en Cyan y el de bloqueo por reporte confirmado, y la nota "Niveles estimados con las K motobombas desplegadas".
- Los textos del mapa no muestran centímetros.

### Cambios de HUD

| Componente     | Cambio                                                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TopBar`       | Chip de fuente ("Motor: datos estimados" o "Datos simulados (respaldo)"), texto "Cargando datos del motor…" y "Calculando…" con `role="status"`, y el aviso de `notice`. Usa `lucide-react` (`Loader`, `Cpu`, `TriangleAlert`). |
| `RoutesTab`    | Línea "Destino" con `ambulanceDestinationName`, cuando existe.                                                                                                                                                                  |
| `PumpsTab`     | Nota "Solo n de K motobombas aportan mejora estimada" cuando `pumps.length < K` y `K > 0`.                                                                                                                                      |
| `IncidentsTab` | `network.edges` en lugar de `FIXTURE_EDGES`.                                                                                                                                                                                    |
| `MapCanvas`    | Monta `useEngineLayers` y `MapLegend`.                                                                                                                                                                                          |
| `App`          | Usa `useEngineSession()` y `ViewerProvider session={…}`; elimina la constante de módulo `createSimulatedDataSource()`.                                                                                                          |

`EmergencyIndicator`, `ComparisonCard`, `SimulationPanel`, `RightPanel` y `AlertsTab` no cambian.

### Compatibilidad con el spec 02

El spec 02 exige que los valores se actualicen en 200 ms porque su fuente es síncrona. Con el Motor, cambios de K con plan en caché y los cambios de hora con la firma ya vista caben en ese presupuesto, pero un cambio de hora que produce una firma nueva en una inundación amplia puede tardar hasta unos 2,5 s. Durante ese lapso el HUD sigue respondiendo, conserva el Snapshot anterior y muestra "Calculando…". Esta desviación se declara aquí y en el Req. 8; la `Fuente_Simulada` conserva los 200 ms.

## Data Models

Se reutilizan sin cambios los tipos de `src/types/domain.ts` y los del Motor (`DatasetBase`, `WeatherSeries`, `ClimateScenario`, `PumpOptimizationResult`, `SafeRoute`). Los tipos nuevos (`SnapshotQuery`, `RoadNetwork`, `EngineContext`, `FeedState`, `SnapshotFeed`, `PumpPlan`, mensajes del Worker) viven en `src/data/engine/`. El único cambio a un tipo existente es aditivo: `SimulationSnapshot.edgeLevels` y `SimulationSnapshot.ambulanceDestinationName`.

### Dataset_Mini para pruebas

`testing/miniDataset.ts` construye en código un `DatasetBase` válido, determinista y pequeño:

- Grilla de 8 × 8 celdas con `buildGrid` sobre un bbox de unos 800 m; varias celdas con `depressionFactor` entre 0 y 0,9.
- Grafo reticular de nodos en los centros de celda con tramos en ambos sentidos, con `cellId` vinculados y nombres de vía repetidos por fila.
- 20 edificios de 1 a 4 plantas, 3 hospitales y 2 clínicas.
- Una `WeatherSeries` de 48 horas con lluvia moderada.

Con esta base, 100 iteraciones de un `optimizePumps` cuestan milisegundos. El dataset real se usa solo en pruebas de integración.

### Valores constantes

| Constante            | Valor                                             | Fuente                       |
| -------------------- | ------------------------------------------------- | ---------------------------- |
| `BASE_OPERATIVA`     | `[-79.8409, -6.7714]`                             | Centro del Mapa_3D (spec 02) |
| `DRAINAGE_MM_H`      | 1                                                 | Medición del diseño          |
| `LOAD_TIMEOUT_MS`    | 20 000                                            | Req. 1.6                     |
| `MAX_PLAN_CACHE`     | 32                                                | Req. 8.9                     |
| `MAX_SNAPSHOT_CACHE` | 16                                                | Diseño                       |
| `MAX_BULLETINS`      | 12                                                | Req. 7.3                     |
| Colores              | los de `levelPresentation` y `ACTIVE_ROUTE_COLOR` | Spec 02                      |

### Reglas de etiquetado

- Ningún campo del Snapshot contiene `waterDepthM`. El Motor la deja en las celdas de la grilla, y la Fuente_Motor no la copia.
- Los textos nuevos (boletines, nota de motobombas, leyenda, chips) usan "estimado" o "estimada" y niveles 1 a 3.
- La población es una estimación a partir de edificios (`PERSONS_PER_LEVEL`) y se presenta como "personas estimadas".

### Límites del modelo

- El Motor modela el pico acumulado; los niveles no descienden con el tiempo.
- Cada celda es de 100 m y el vínculo celda-tramo usa el punto medio del tramo.
- El grafo tiene componentes sin salida a un centro de salud, por eso el máximo de población conectada es el de condiciones normales y no la población total.

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

Reflexión de redundancia: 1.7 y 1.8 se fusionaron en la Property 1 (carga robusta): cualquier respuesta, válida o no, produce un `Result` sin excepción, y el mensaje de error no está vacío. 2.4 (forma de `ambulanceDestinationName`) se cubre dentro de la Property 2 (forma completa del snapshot), igual que 5.1 (orden de los indicadores). 2.8 (sin reloj ni aleatoriedad) es el mismo enunciado que 2.6 (determinismo) y no se repite. 4.2 se fusionó con 4.8: ambas afirman que el prefijo cacheado coincide con `optimizePumps(pumpCount=K)` directo, así que una sola propiedad de modelo basta (y 4.6, K=0, es el caso trivial de esa misma propiedad, generado por el rango de K). 5.9 (before/max no dependen de K) se incorporó a la Property 14 (monotonía y coherencia en K) como una aserción adicional, igual que hizo el spec 02 con su Property 13. 7.5 y 11.4 piden lo mismo, "estimado/estimada" en los textos nuevos, y se unieron en una sola propiedad de etiquetado. 3.1, 3.2 y 3.3 describen el mismo contrato de `climateFor` (series y drenaje constante) y se verifican en una única propiedad parametrizada por escenario.

### Property 1: Carga robusta de datos externos

_For any_ valor JSON arbitrario (incluida basura, objetos incompletos, `null` y estructuras anidadas) entregado como respuesta del dataset o del clima, `loadEngineData` nunca lanza una excepción: devuelve `ok` solo cuando ambas validaciones (`loadDataset`, `parseWeatherCache`) tienen éxito, y devuelve `err` con un mensaje de texto no vacío en cualquier otro caso.

**Validates: Requirements 1.2, 1.7, 1.8**

### Property 2: Forma completa del Snapshot del Motor

_For any_ consulta válida (escenario, hora entera en [0, 48], K entero en [0, 10], conjunto de tramos bloqueados existentes en la red), el `SimulationSnapshot` que devuelve la Fuente_Motor tiene exactamente tres indicadores en el orden `poblacion-conectada`, `hospitales-accesibles`, `vias-nivel-3`; `pumps.length` es menor o igual que K; `ambulanceRoute` es `null` o un `RouteResult` válido; y `ambulanceDestinationName`, si está presente, es una cadena no vacía.

**Validates: Requirements 2.1, 2.4, 5.1**

### Property 3: `edgeLevels` contiene solo tramos en Nivel 2 o 3

_For any_ consulta válida, cada valor del mapa `edgeLevels` del Snapshot resultante es 2 o 3; ningún tramo en Nivel 1 aparece como clave.

**Validates: Requirements 2.3**

### Property 4: `edgeLevels` de la Fuente_Simulada coincide con sus fixtures

_For any_ escenario, hora y K de los fixtures, el conjunto de pares `(EdgeId, FloodLevel)` de `edgeLevels` es exactamente el de los tramos de `FIXTURE_EDGES` cuyo nivel calculado es 2 o 3 para esa combinación.

**Validates: Requirements 2.5**

### Property 5: Determinismo de la Fuente_Motor

_For any_ consulta válida, dos llamadas consecutivas a `snapshot(query)` con los mismos argumentos y el mismo `EngineContext` devuelven resultados estructuralmente iguales.

**Validates: Requirements 2.6, 2.8**

### Property 6: Normalización de hora y K fuera de rango

_For any_ número (incluido no entero, negativo o mayor que el máximo) usado como `hour` o como `k`, el Snapshot resultante es igual al que se obtiene con ese valor truncado a entero y acotado a [0, 48] o [0, 10] respectivamente.

**Validates: Requirements 2.7**

### Property 7: Contrato de `climateFor`

_For any_ escenario y hora entera en [0, 48], `climateFor` devuelve un `ClimateScenario` con `drainageMmH` igual a 1, y con `precipitationMm` y `saturation` de longitud `hora + 1` iguales, posición a posición, al prefijo de esa longitud de la serie correspondiente al escenario (la serie real para `pronostico-48h`, acotada a su longitud; la fórmula fija para cada Escenario_Sintetico).

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 8: Monotonía de la serie climática en la hora

_For any_ escenario y cualquier par de horas enteras h1 <= h2 en [0, 48], la serie que devuelve `climateFor(escenario, h1, …)` es exactamente el prefijo de longitud h1 + 1 de la serie que devuelve `climateFor(escenario, h2, …)`.

**Validates: Requirements 3.4**

### Property 9: Monotonía del nivel de cada tramo con la hora

_For any_ escenario y cualquier par de horas enteras h1 <= h2 en [0, 48], con K = 0 y sin tramos bloqueados, el nivel de cada tramo de la Red_Vial en la hora h2 es mayor o igual que su nivel en la hora h1.

**Validates: Requirements 3.5**

### Property 10: `climateFor` siempre produce una serie aceptada por `simulateFlood`

_For any_ escenario y hora entera en [0, 48], `simulateFlood(grid, climateFor(escenario, hora, clima))` devuelve `ok`.

**Validates: Requirements 3.9**

### Property 11: El plan cacheado coincide con el optimizador directo para todo K

_For any_ estado de niveles de celda y conjunto de tramos bloqueados, y _for any_ K entero en [0, 10], las primeras K colocaciones del plan calculado una vez con `pumpCount = MAX_PUMPS` son iguales, en el mismo orden, a las colocaciones que devuelve `optimizePumps` llamado directamente con `pumpCount = K` sobre la misma entrada.

**Validates: Requirements 4.2, 4.6, 4.8**

### Property 12: Conversión de colocación a `PumpPlacement`

_For any_ `PumpRankEntry` válido (con una celda existente en la grilla) y su posición K en el ranking, el `PumpPlacement` derivado cumple: `id` es `"pump-" + rank`, `position` es el centro de esa celda, `nodeId` es el nodo más cercano a ese centro, `radiusM` es la mitad de `cellSizeM`, `expectedLevelReduction` es `levelBefore − 1`, `coveredCellIds` contiene exactamente esa celda, y `active` es verdadero.

**Validates: Requirements 4.5**

### Property 13: Coherencia aritmética de los indicadores Antes/Después

_For any_ consulta válida y _for any_ K entero en [0, 10]: el valor "Después" de `poblacion-conectada` es igual al valor "Antes" más la población acumulada reconectada de las primeras K colocaciones del plan, acotado al máximo; el valor "Después" de `hospitales-accesibles` es igual a la cantidad de hospitales alcanzables desde la Base_Operativa con los niveles de celda drenados por esas K colocaciones; y el valor "Después" de `vias-nivel-3` es igual al tamaño de la unión de los tramos en Nivel 3 (con esos niveles drenados) y los tramos bloqueados.

**Validates: Requirements 5.2, 5.4, 5.5**

### Property 14: Rango, monotonía en K y estabilidad de Antes/máximo

_For any_ consulta válida y _for any_ par K1 <= K2 en [0, 10] con el mismo escenario, hora y tramos bloqueados: cada indicador cumple que "Antes" y "Después" son enteros en [0, max]; "Antes" y "max" son iguales para K1 y K2; `after(K2) >= after(K1)` para `poblacion-conectada` y `hospitales-accesibles`; y `after(K2) <= after(K1)` para `vias-nivel-3`. Con K = 0, "Después" es igual a "Antes" en los tres indicadores.

**Validates: Requirements 5.6, 5.7, 5.8, 5.9**

### Property 15: Selección del hospital de ruta más corta

_For any_ conjunto de hospitales candidatos y estado de niveles y bloqueos, la ruta que devuelve `buildAmbulanceRoute` como elegida tiene un tiempo estimado menor o igual que el de la ruta hacia cualquier otro hospital alcanzable calculada con los mismos parámetros, y, ante un empate en el tiempo, el nodo destino elegido es el de menor identificador entre los empatados.

**Validates: Requirements 6.2**

### Property 16: La ruta hallada evita Nivel 3 y tramos bloqueados

_For any_ resultado de `buildAmbulanceRoute` con `found` verdadero, ningún `edgeId` de la ruta pertenece al conjunto de tramos bloqueados ni tiene Nivel 3 en los niveles usados para calcularla.

**Validates: Requirements 6.3**

### Property 17: Nombre del hospital destino

_For any_ `HealthFacility` elegido como destino, `ambulanceDestinationName` es igual a su campo `name` cuando este existe y no es una cadena vacía, y es `"Hospital sin nombre"` en caso contrario.

**Validates: Requirements 6.7**

### Property 18: Nivel máximo del escenario

_For any_ estado de `edgeLevels` sin motobombas y _for any_ conjunto de tramos bloqueados, `maxLevel` es igual a 3 si el conjunto de bloqueados no está vacío, y es igual al nivel más alto presente en `edgeLevels` (o 1 si está vacío) en caso contrario.

**Validates: Requirements 7.1**

### Property 19: Agrupación de boletines por vía

_For any_ mapa `edgeLevels` con nombres de vía variados, la cantidad de boletines generados antes de aplicar el límite es igual a la cantidad de nombres de vía distintos con al menos un tramo en Nivel 2 o 3, y el nivel de cada boletín es el máximo nivel entre los tramos de ese nombre.

**Validates: Requirements 7.2**

### Property 20: Límite y orden de los boletines

_For any_ conjunto de boletines generado, el resultado final tiene como máximo 12 elementos y está ordenado por nivel descendente y, en caso de igualdad, por nombre de vía ascendente.

**Validates: Requirements 7.3**

### Property 21: Fecha de emisión del boletín

_For any_ hora entera en [0, 48] y cualquier instante base válido, `issuedAt` de cada boletín generado para esa hora es exactamente la representación ISO 8601 de `baseMs + hora × 3 600 000`.

**Validates: Requirements 7.4**

### Property 22: Caché LRU de planes de motobombas

_For any_ secuencia de operaciones `set` con firmas (posiblemente repetidas) sobre un caché con capacidad máxima N, el caché nunca contiene más de N entradas, y toda firma consultada con `get` inmediatamente después de insertarse sigue presente hasta que N inserciones distintas posteriores la desplacen por ser la menos usada recientemente.

**Validates: Requirements 8.9**

### Property 23: Latest-wins del Alimentador asíncrono

_For any_ secuencia de Consultas emitidas a un `SnapshotFeed` asíncrono mientras un cálculo está en curso, y _for any_ orden de resolución de esos cálculos: en todo momento hay como máximo un cálculo en curso; el Snapshot vigente no cambia mientras el cálculo de la Consulta más reciente no ha resuelto; y el Snapshot final publicado corresponde siempre a la última Consulta solicitada, nunca a una Consulta ya superada por otra más nueva.

**Validates: Requirements 8.3, 8.4, 8.5**

### Property 24: Un tramo por `RoadEdge` en la Capa_Vias

_For any_ lista de `RoadEdge`, `roadsFeatureCollection` produce exactamente un `Feature` de tipo `LineString` por tramo, con `id` igual al `EdgeId` del tramo y la misma geometría.

**Validates: Requirements 9.1**

### Property 25: Color por nivel con Nivel 1 por defecto

_For any_ `EdgeId` y _for any_ mapa `edgeLevels`, la función de color de tramo devuelve Emerald si el id está ausente de `edgeLevels` o su valor es 1, Amber si es 2, y Crimson si es 3.

**Validates: Requirements 9.2**

### Property 26: Orden de opacidad y ancho por nivel

_For any_ par de niveles L1 < L2 en {1, 2, 3}, la opacidad y el ancho de línea asignados a L2 son mayores o iguales que los asignados a L1.

**Validates: Requirements 9.3**

### Property 27: Diferencia exacta de niveles entre Snapshots

_For any_ par de mapas `edgeLevels` (anterior y nuevo), `diffEdgeLevels` devuelve exactamente los pares `(EdgeId, nivel)` cuyo nivel cambió entre ambos mapas (incluida la aparición o desaparición de una clave, tratada como un cambio desde o hacia Nivel 1), y ningún par cuyo nivel es igual en ambos.

**Validates: Requirements 9.4**

### Property 28: Capa de ruta vacía sin ruta hallada

_For any_ `RouteResult` con `found` falso, o `null`, `routeFeatureCollection` devuelve una colección sin `features`.

**Validates: Requirements 9.6**

### Property 29: Un punto por motobomba con su ranking

_For any_ lista de `PumpPlacement` ordenada por ranking, `pumpsFeatureCollection` produce un `Feature` de tipo `Point` por cada elemento, en la posición de la motobomba, con `properties.rank` igual a su posición de uno en adelante en la lista.

**Validates: Requirements 9.7**

### Property 30: Filtrado exacto de tramos bloqueados

_For any_ lista de `RoadEdge` y _for any_ conjunto de identificadores, `blockedFeatureCollection` incluye exactamente los tramos cuyo id pertenece al conjunto, y ningún otro.

**Validates: Requirements 9.8**

### Property 31: Sincronización de Bloqueos_Reporte con el almacén de triaje

_For any_ secuencia de reportes de triaje con estados y niveles finales variados, y _for any_ Red_Vial, el valor de `reportBlockedEdgeIds` tras procesar esa secuencia es igual a `blockedEdgeIds(reportes, red.edges)` proyectado sobre los ids existentes en la red.

**Validates: Requirements 10.2**

### Property 32: Proyección de Bloqueos_Reporte sobre la Red_Vial

_For any_ lista de identificadores (con repetidos y con ids que no existen en la red) y _for any_ Red_Vial, `projectBlockedEdges` devuelve los ids que existen en la red, sin duplicados y en orden ascendente.

**Validates: Requirements 10.4**

### Property 33: Agregar tramos bloqueados no mejora la conectividad

_For any_ estado de niveles de celda y _for any_ conjunto de tramos bloqueados B1, y _for any_ superconjunto B2 de B1: con el mismo K, `poblacion-conectada` y `hospitales-accesibles` con B2 son menores o iguales que con B1 (en "Antes" y en "Después"), y `vias-nivel-3` con B2 es mayor o igual que con B1.

**Validates: Requirements 10.7**

### Property 34: `edgeLevels` no depende de los tramos bloqueados

_For any_ estado de niveles de celda y _for any_ dos conjuntos distintos de tramos bloqueados, `edgeLevelsFor` calculado sobre el mismo estado de celdas devuelve el mismo mapa en ambos casos.

**Validates: Requirements 10.8**

### Property 35: Ausencia de centímetros fuera de las descripciones fijas

_For any_ consulta válida, el texto de los boletines generados y del nombre del hospital destino del Snapshot no contiene el patrón `\d+\s?cm`, y ningún campo del Snapshot incluye `waterDepthM`.

**Validates: Requirements 11.3**

### Property 36: Etiquetado de cifras nuevas como estimadas

_For any_ boletín generado y _for any_ texto de presentación de población, hospitales, vías, distancia o tiempo construido con las funciones de formato de este spec, el texto contiene "estimado" o "estimada".

**Validates: Requirements 7.5, 11.4**

## Error Handling

| Situación                                                                                                       | Detección                                                         | Comportamiento                                                                                                                      | Req. |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Fallo de red o estado HTTP no exitoso al cargar el dataset o el clima                                           | `fetchJson` rechaza o `response.ok` es falso                      | `Result` `err` con causa en español; Estado_Datos pasa a "respaldo" con aviso en `TopBar`                                           | 1.6  |
| Tiempo de carga agotado                                                                                         | `AbortController` con temporizador de 20 000 ms                   | Igual que el fallo de red                                                                                                           | 1.6  |
| JSON del dataset o del clima inválido según el Motor                                                            | `loadDataset` o `parseWeatherCache` devuelven `err`               | Aviso con el `field` o el `reason` informado por el Motor                                                                           | 1.7  |
| `optimizePumps` o `findSafeRoute` devuelven `err` (entrada inválida)                                            | Verificación del `Result` tras cada llamada del Motor             | Se lanza un `Error` con mensaje en español que incluye el `kind` del `EngineError`; el Alimentador lo captura                       | 2.9  |
| El cálculo en el Worker o en el hilo principal lanza o rechaza                                                  | `try/catch` en `engine.worker.ts` y en `createInlineRunner`       | El Alimentador publica `error`, `useEngineSession` pasa a "respaldo" y conserva el último Snapshot válido hasta el cambio de fuente | 8.7  |
| El `Worker` no se puede crear o emite `error` antes de `ready`                                                  | `createWorkerRunner().init` rechaza                               | `useEngineSession` usa `createInlineRunner` con el mismo código de cálculo, sin aviso al usuario (no es una degradación de datos)   | 8.6  |
| Ningún hospital alcanzable desde la Base_Operativa                                                              | `findSafeRoute` devuelve `found: false` para todos los candidatos | `ambulanceRoute.found = false`; destino el hospital más cercano en línea recta; `RoutesTab` muestra el aviso existente del spec 02  | 6.4  |
| Dataset sin establecimientos de tipo `hospital`                                                                 | `ctx.hospitals` vacío tras el filtro                              | Se usan todos los establecimientos de salud como candidatos                                                                         | 6.5  |
| Dataset sin establecimientos de salud                                                                           | `dataset.healthFacilities` vacío                                  | `ambulanceRoute: null`; `RoutesTab` muestra su mensaje de "sin datos" existente                                                     | 6.6  |
| Reporte de triaje con identificadores de tramo que no existen en la Red_Vial real (fixtures antiguos `osm-w-…`) | `projectBlockedEdges` filtra por pertenencia a `network.edgeIds`  | El identificador se descarta en silencio; no afecta al ruteo                                                                        | 10.4 |
| Plan de motobombas sin colocaciones suficientes para K                                                          | `plan.result.placements.length < K`                               | `PumpsTab` muestra la nota "Solo n de K motobombas aportan mejora estimada"                                                         | 4.7  |

Todos los mensajes de error visibles están en español, en una sola línea y sin trazas de pila. El estado "respaldo" es siempre reversible: una recarga de página reintenta la carga del Motor.

## Testing Strategy

Enfoque dual: pruebas unitarias para ejemplos concretos, casos límite, cableado entre módulos y comportamiento de componentes; pruebas de propiedades para la lógica pura con muchas entradas generadas.

### Dónde aplica PBT

Aplica a las funciones puras de `src/data/engine/` (mapeo de clima, niveles por tramo, indicadores, ruta, boletines, caché LRU, transformaciones GeoJSON del mapa) y a la máquina de estados del `SnapshotFeed` asíncrono (comportamiento ante secuencias de solicitudes y resoluciones, modelado con promesas controladas por el test, no con temporizadores reales). **No aplica** a la creación del `Worker`, al renderizado de componentes, a los estilos visuales, a la descarga de los archivos estáticos ni a la medición de tiempos de pared: para eso se usan ejemplos, mocks e inspección de llamadas.

### Pruebas de propiedades

- Biblioteca: **fast-check**, ya presente en el proyecto, ejecutada con Vitest.
- Cada propiedad de la sección anterior se implementa con **una sola** prueba, con un mínimo de **100 iteraciones** (`fc.assert(…, { numRuns: 100 })`).
- Cada prueba lleva el comentario `Feature: 04-integracion-motor, Property N: <texto de la propiedad>`.
- Las propiedades que ejercitan el Motor (6, 7 a 21, 33, 34) usan el `Dataset_Mini` de `testing/miniDataset.ts`, no el dataset real, para que 100 iteraciones sean rápidas y deterministas.
- Generadores principales: `fc.constantFrom('pronostico-48h', 'tormenta-moderada', 'nino-costero')`, `fc.integer({min: 0, max: 48})`, `fc.integer({min: 0, max: 10})`, `fc.subarray(edgeIdsDelDatasetMini)` para tramos bloqueados, `fc.array(fc.record({...}))` para secuencias de reportes y de operaciones de caché, y `fc.jsonValue()` para la Property 1 (carga robusta).
- La Property 11 (modelo contra `optimizePumps` directo) y la Property 15 (selección de hospital) son pruebas basadas en modelo: comparan el resultado de la implementación optimizada contra una implementación de referencia más simple sobre la misma entrada generada.
- La Property 23 (latest-wins) se implementa con un `ComputeRunner` de prueba cuyas promesas se resuelven en un orden controlado por el generador (una secuencia de índices de resolución), para cubrir reordenamientos sin depender de temporizadores reales.
- Archivos: `src/data/engine/**/*.test.ts` y `src/ui/map/*.test.ts`.

### Pruebas unitarias y de ejemplo

- `loadEngineData`: éxito con ambos archivos válidos; cada rama de fallo de la tabla de errores con un `fetchJson` simulado.
- Cableado del `EngineContext` y de `createEngineSimulator`: `optimizePumps` se llama con `pumpCount = MAX_PUMPS`; el plan se reutiliza al cambiar solo K o con una hora de firma repetida (conteo de invocaciones con un optimizador inyectado); `findSafeRoute` y `optimizePumps` reciben `blockedEdgeIds`.
- Casos límite de hora 0 y hora 48 por escenario sobre el **dataset real** (`public/data/chiclayo-base.json`), para fijar y documentar las constantes de `scenarios.ts` (Req. 3.6, 3.7, 3.8); estas pruebas de integración son las únicas que usan el dataset completo, aparte de una prueba de humo del pipeline completo.
- Casos límite de ruta: ningún hospital alcanzable, sin hospitales de tipo `hospital`, sin establecimientos de salud.
- `Fuente_Motor` con error del Motor (`optimizePumps` o `findSafeRoute` devuelven `err` con una entrada fabricada) produce un `Error` con mensaje en español.
- `SnapshotFeed`: Worker que falla al iniciar usa el runner en línea; un cálculo que rechaza pasa a "respaldo".
- Componentes con Testing Library (jsdom, `maplibre-gl` simulado): `TopBar` con los tres chips de Estado_Datos y el aviso; `RoutesTab` con y sin `ambulanceDestinationName`; `PumpsTab` con la nota de colocaciones insuficientes; `IncidentsTab` recibiendo `network.edges`; `MapLegend` con los tres niveles, los símbolos Cyan y el de bloqueo, y el estilo `FloatingPanel`.
- Integración de triaje: reportes CONFIRMADOS preexistentes en el almacén producen `reportBlockedEdgeIds` no vacío al montar, sin acción del operador; un cambio de `reportBlockedEdgeIds` dispara una nueva `feed.request` con esos bloqueos.
- `roadsFeatureCollection` y `pumpsFeatureCollection` con la ruta del spec 02 (`ACTIVE_ROUTE_COLOR`) en un caso de ejemplo visual.

### Pruebas de humo e integración final

- `npx tsc -b` y `npx tsc -p amplify` sin errores.
- `npm run lint` sin errores, incluida la regla de arquitectura extendida a `src/data/engine/`.
- `npx vitest run` en verde.
- `npm run build` sin errores, con el Worker emitido como módulo ES.
- Una prueba de humo end-to-end (sin DOM, solo lógica): cargar el dataset y el clima reales, construir el `EngineContext`, pedir un Snapshot para cada Escenario_Lluvia en la hora 48 y K = 10, y comprobar que no lanza y que devuelve una forma válida. No repite las propiedades; solo confirma que el pipeline completo corre sobre los datos reales.
