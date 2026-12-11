# Design Document

## Overview

Este diseño cubre los módulos M0 (datos base) y M1 (motor de inundación) de CotaCero Chiclayo.

- **M0** son dos scripts Node (`scripts/fetch-chiclayo.ts` y `scripts/fetch-weather.ts`) que hacen las consultas de red, y un conjunto de funciones puras en `/src/engine` que transforman la respuesta de Overpass en el `Dataset_Base`.
- **M1** es `src/engine/floodEngine.ts`, que recibe la precipitación horaria y la saturación del suelo y calcula el nivel operativo de cada celda y de cada arista.

Decisiones clave:

- **La red solo existe en `/scripts`.** Los scripts hacen `fetch` y escriben archivos. Toda la lógica (parseo de Overpass, construcción del grafo, grilla, depresiones, vinculación, validación) vive en `/src/engine` como funciones puras. Así se prueban con Vitest sin red y el motor corre offline en el navegador.
- **Funciones puras sobre datos inmutables, con errores como valores.** Las operaciones que pueden fallar devuelven `Result<T, E>`. Esto da determinismo y evita mutar entradas.
- **Una arista, una celda.** Cada arista se vincula en M0 a la celda de su punto medio. M1 solo busca el nivel de esa celda. Es una simplificación deliberada: una vía larga que cruza varias celdas toma el nivel de la celda central.
- **Modelo de almacenamiento horario con factor de depresión.** Se calcula una reserva de agua común a toda el área a partir de la lluvia, la saturación y el drenaje. La profundidad de cada celda es esa reserva multiplicada por `1 + GAIN × depresión`. Es monótono en cada parámetro, lo que permite probar las relaciones del Req. 8 como propiedades, y cuesta O(horas + celdas). Un modelo hidrológico más fino puede sustituirlo sin cambiar la API.
- **Sin elevación.** Overpass no entrega elevación, así que el `Factor_Depresion` calibrado en las cuencas ciegas reemplaza al relieve. `elevationM` queda en 0.
- **Calibración como datos.** Las `Zona_Depresion` están en `scripts/data/depresiones-chiclayo.json`. El usuario debe verificarlas. El diseño no inventa cuencas.
- **Niveles como única salida para la interfaz.** `waterDepthM` es interno. El motor expone `level` y su etiqueta con la palabra "estimado".
- **Dependencias.** Se agregan solo como `devDependencies`: `fast-check` para propiedades y `tsx` para ejecutar los scripts. Open-Meteo y Overpass no requieren token.

## Architecture

```mermaid
flowchart TD
  subgraph Scripts [/scripts - Node, con red/]
    SD[fetch-chiclayo.ts]
    SW[fetch-weather.ts]
  end
  subgraph Engine [/src/engine - TypeScript puro/]
    OQ[overpass.ts: query y parseo]
    BG[buildRoadGraph]
    GR[buildGrid]
    DEP[applyDepressions]
    LK[linkEdgesToCells]
    DS[dataset.ts: serialize / load]
    WX[weather.ts: parse caché]
    FE[floodEngine.ts]
  end
  OVP[(Overpass API)] --> SD
  OME[(Open-Meteo)] --> SW
  SD --> OQ --> BG --> GR --> DEP --> LK --> DS
  CFG[(config bbox y depresiones)] --> SD
  DS --> BASE[(public/data/chiclayo-base.json)]
  SW --> CACHE[(public/data/open-meteo-cache.json)]
  BASE --> LOAD[loadDataset]
  CACHE --> WX
  LOAD --> FE
  WX --> FE
  FE --> OUT[Celdas y aristas con nivel 1, 2 o 3]
```

Estructura de archivos:

```text
scripts/
  fetch-chiclayo.ts          # red + escritura de chiclayo-base.json
  fetch-weather.ts           # red + escritura de open-meteo-cache.json
  config/chiclayo.config.ts  # Cuadrante_Estudio y parámetros
  data/depresiones-chiclayo.json
src/engine/
  index.ts
  result.ts  errors.ts  geo.ts
  graph/        types.ts  buildRoadGraph.ts  query.ts
  data/         overpass.ts  buildGrid.ts  depressions.ts  linkEdges.ts  dataset.ts  weather.ts
  floodEngine.ts  levels.ts
public/data/
  chiclayo-base.json
  open-meteo-cache.json
```

## Components and Interfaces

### Tipos comunes y cambios en `domain.ts`

```ts
// result.ts
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

// errors.ts
export type EngineError =
  | { kind: 'EMPTY_GRAPH'; rejected: readonly RejectedSegment[] }
  | { kind: 'INVALID_BBOX'; reason: string }
  | { kind: 'INVALID_ZONE'; zone: string; reason: string }
  | { kind: 'INVALID_DATASET'; field: string; reason: string }
  | { kind: 'INVALID_WEATHER'; reason: string }
  | { kind: 'INVALID_SCENARIO'; reason: string }
  | { kind: 'OVERPASS_PARSE'; reason: string };
```

Cambios aditivos en `src/types/domain.ts` (campos opcionales, no rompen el código existente):

```ts
interface RoadEdge { /* ... */ baseSpeedKmh?: number; cellId?: CellId }
interface GridCell { /* ... */ depressionFactor?: number }
```

### Descarga y parseo de Overpass (Req. 1)

```ts
// data/overpass.ts (puro)
export interface Bbox { west: number; south: number; east: number; north: number }
export function buildOverpassQuery(bbox: Bbox): string;
export function parseOverpass(json: unknown): Result<ParsedOsm, EngineError>;
export function speedFromTags(tags: Record<string, string>): number;      // km/h, siempre > 0
export function heightFromTags(tags: Record<string, string>): { heightM?: number; levels?: number };

export interface Building { id: string; centroid: LngLat; footprint: readonly LngLat[]; heightM?: number; levels?: number }
export interface HealthFacility { id: string; name?: string; position: LngLat; kind: string }
export interface ParsedOsm { segments: RoadSegmentInput[]; buildings: Building[]; healthFacilities: HealthFacility[] }
```

- La consulta pide en una sola llamada `way["highway"]` de las clases transitables (`motorway`, `trunk`, `primary`, `secondary`, `tertiary`, `unclassified`, `residential`, `living_street`, `service` y sus `_link`), `way["building"]` y `nwr["amenity"~"hospital|clinic|doctors"]`, `nwr["healthcare"]`, con `out geom;` dentro del bbox.
- `speedFromTags`: si `maxspeed` es un número con o sin "km/h", lo usa. Si es "mph", lo convierte. En cualquier otro caso usa la tabla por clase (por ejemplo `primary` 50, `secondary` 40, `tertiary` 40, `residential` 30, `service` 20) y 30 km/h para clases no listadas.
- `heightFromTags`: `height` numérico tiene prioridad. Si no hay, `building:levels × 3`. Si no hay ninguno, no devuelve altura.
- Sentido: `oneway` igual a `yes`, `1`, `true` o `junction=roundabout` marca sentido único. `oneway=-1` invierte las coordenadas y marca sentido único.
- Los elementos con geometría de relación (multipolígonos) se ignoran en esta versión.

`scripts/fetch-chiclayo.ts`:

1. Lee `chiclayo.config.ts` y `depresiones-chiclayo.json`.
2. Hace `fetch` POST a Overpass con la consulta y un `AbortController` con tiempo límite de 60 s.
3. Llama `parseOverpass`, `buildRoadGraph`, `buildGrid`, `applyDepressions`, `linkEdgesToCells` y `serializeDataset`.
4. Escribe a un archivo temporal y lo renombra a `public/data/chiclayo-base.json` solo si todo tuvo éxito. Si falla cualquier paso, imprime el error en `stderr`, termina con código 1 y no toca el archivo existente.

### Grafo vial (Req. 2, 3)

```ts
// graph/types.ts
export interface RoadSegmentInput {
  id: string; coordinates: readonly LngLat[]; oneway?: boolean; name?: string; baseSpeedKmh: number;
}
export interface RejectedSegment { id: string; reason: 'TOO_FEW_VERTICES' | 'OUT_OF_WGS84_RANGE' }
export interface RoadGraph { nodes: readonly RoadNode[]; edges: readonly RoadEdge[]; rejected: readonly RejectedSegment[] }

export function buildRoadGraph(segments: readonly RoadSegmentInput[]): Result<RoadGraph, EngineError>;

// graph/query.ts
export function indexGraph(graph: RoadGraph): GraphIndex;
export function getNode(i: GraphIndex, id: NodeId): RoadNode | undefined;
export function getEdge(i: GraphIndex, id: EdgeId): RoadEdge | undefined;
export function outgoingEdges(i: GraphIndex, id: NodeId): readonly RoadEdge[];
export function nearestNode(i: GraphIndex, p: LngLat): RoadNode | undefined;
```

- Un segmento es válido con al menos dos vértices y coordenadas dentro de lng ∈ [-180, 180] y lat ∈ [-90, 90]. Si no, va a `rejected`.
- Los extremos se normalizan a la clave `"lng,lat"` con 7 decimales. Los ids de nodo son `n{k}` por orden de primera aparición. Los ids de arista son `e{k}`. Un segmento bidireccional genera la arista directa y luego la inversa con geometría invertida.
- `lengthM` es la suma de distancias haversine. Cada arista copia `baseSpeedKmh` del segmento. `level` inicial es 1. `elevationM` de los nodos es 0.
- Sin segmentos válidos devuelve `EMPTY_GRAPH`.
- `nearestNode` es una búsqueda lineal con desempate por menor `id` lexicográfico. Un índice espacial queda como mejora futura.

### Grilla, depresiones y vinculación (Req. 4, 5)

```ts
// data/buildGrid.ts
export const CELL_SIZE_M = 100;
export interface Grid { bbox: Bbox; cellSizeM: number; rows: number; cols: number; cells: readonly GridCell[] }
export function buildGrid(bbox: Bbox, cellSizeM?: number): Result<Grid, EngineError>;
export function cellIdAt(row: number, col: number): CellId;            // "r{row}c{col}"
export function locateCell(grid: Grid, p: LngLat): CellId | undefined;

// data/depressions.ts
export interface DepressionZone { name: string; center: LngLat; radiusM: number; maxFactor: number }
export function applyDepressions(grid: Grid, zones: readonly DepressionZone[]): Result<Grid, EngineError>;

// data/linkEdges.ts
export function edgeMidpoint(edge: RoadEdge): LngLat;
export function linkEdgesToCells(graph: RoadGraph, grid: Grid): { graph: RoadGraph; uncoveredEdgeIds: readonly EdgeId[] };
```

- `buildGrid` devuelve `INVALID_BBOX` si `west >= east`, `south >= north`, algún valor no es finito, o `cellSizeM <= 0`. Convierte metros a grados con 111 320 m por grado de latitud y 111 320 × cos(lat media) por grado de longitud. `rows` y `cols` son el techo de la dimensión sobre 100 m, con mínimo 1. Las celdas se ordenan por fila y columna.
- `applyDepressions`: para cada celda y zona, con `d` la distancia haversine del centro de la celda al centro de la zona, el factor es `maxFactor × (1 − d / radiusM)` si `d < radiusM`, y 0 si no. El factor de la celda es el máximo entre zonas. Es decreciente con `d` y menor o igual a `maxFactor`. Una zona con `radiusM <= 0`, `maxFactor < 0` o valores no finitos devuelve `INVALID_ZONE`.
- `edgeMidpoint` recorre la geometría hasta la mitad de `lengthM` e interpola dentro del segmento correspondiente.
- `linkEdgesToCells` asigna `cellId = locateCell(grid, edgeMidpoint(edge))`. Si es `undefined`, no asigna `cellId` y agrega el id a `uncoveredEdgeIds`. Devuelve un grafo nuevo con copias de las aristas.

### Dataset y clima (Req. 6, 7)

```ts
// data/dataset.ts
export const DATASET_SCHEMA_VERSION = 1;
export interface DatasetBase {
  schemaVersion: 1; generatedAt: string; bbox: Bbox;
  graph: RoadGraph; grid: Grid; buildings: Building[]; healthFacilities: HealthFacility[];
}
export function serializeDataset(d: DatasetBase): string;
export function loadDataset(json: unknown): Result<DatasetBase, EngineError>;

// data/weather.ts
export interface WeatherSeries { times: string[]; precipitationMm: number[]; saturation: number[] }
export function weatherUrl(center: LngLat): string;
export function parseWeatherCache(json: unknown): Result<WeatherSeries, EngineError>;
```

- `serializeDataset` genera JSON con claves en orden fijo. `generatedAt` lo pasa el script, el motor no lee la hora.
- `loadDataset` valida tipos, la versión de esquema y que cada `cellId` de arista exista en `grid.cells`. Devuelve `INVALID_DATASET` con el campo infractor.
- `weatherUrl` pide a `https://api.open-meteo.com/v1/forecast` las variables horarias `precipitation` y `soil_moisture_0_to_1cm` para el centro del cuadrante, con `past_days=2` y `forecast_days=3`.
- La caché guarda `{ fetchedAt, response }`. `parseWeatherCache` exige ambas series con igual longitud, valores numéricos, precipitación mayor o igual a cero. La saturación normaliza la humedad del suelo θ (m³/m³) como `clamp((θ − 0.10) / (0.45 − 0.10), 0, 1)`. Las constantes 0,10 y 0,45 son ajustables y deben calibrarse para el suelo de Chiclayo.
- `scripts/fetch-weather.ts` escribe la caché solo si la respuesta es válida. Si falla la red o la validación, conserva la caché previa y sale con código 1.

### Motor de inundación (Req. 8, 9, 10)

```ts
// floodEngine.ts
export interface ClimateScenario {
  precipitationMm: readonly number[];   // por hora, >= 0
  saturation: readonly number[];        // por hora, 0..1, misma longitud
  drainageMmH: number;                  // >= 0
}
export function simulateFlood(grid: Grid, scenario: ClimateScenario): Result<Grid, EngineError>;
export interface FloodedGraph { graph: RoadGraph; uncoveredEdgeIds: readonly EdgeId[] }
export function applyFloodToGraph(graph: RoadGraph, grid: Grid): FloodedGraph;

// levels.ts
export const LEVEL_2_THRESHOLD_M = 0.15;
export const LEVEL_3_THRESHOLD_M = 0.30;
export function depthToLevel(depthM: number): FloodLevel;
export function levelLabel(level: FloodLevel): string;
export function isBlocked(edge: Pick<RoadEdge, 'level'>): boolean;
```

`simulateFlood`:

1. Valida el escenario. Devuelve `INVALID_SCENARIO` si las series tienen distinta longitud, hay precipitación negativa, saturación fuera de [0, 1], drenaje negativo o valores no finitos.
2. Recorre las horas con `S₀ = 0`. Para cada hora `h`: `c_h = C_MIN + (1 − C_MIN) × saturación_h` con `C_MIN = 0,2`, y `S_h = max(0, S_{h−1} + precipitación_h × c_h − drenaje)`.
3. La reserva pico es `S* = max_h S_h`, en mm. La profundidad base es `S* / 1000` m.
4. Para cada celda: `waterDepthM = (S* / 1000) × (1 + GAIN × depressionFactor)` con `GAIN = 4` y `depressionFactor` en 0 si no está definido.
5. `level = depthToLevel(waterDepthM)`. Devuelve una grilla nueva.

La recurrencia es creciente en precipitación y saturación y decreciente en drenaje, porque `max(0, ·)` y la suma preservan el orden. Con precipitación cero, `S_h = 0` y todas las profundidades son 0. Los umbrales de nivel y `GAIN` son constantes nombradas.

`depthToLevel`: menor que 0,15 es Nivel 1. De 0,15 a menos de 0,30 es Nivel 2. 0,30 o más es Nivel 3. Las etiquetas son "Nivel 1: normal (estimado)", "Nivel 2: anegamiento moderado (estimado)" y "Nivel 3: crítico, vía bloqueada (estimado)".

`applyFloodToGraph`: para cada arista busca la celda por `cellId` en un `Map` y copia su `level`. Sin `cellId`, o con un `cellId` ausente de la grilla, asigna Nivel 1 y agrega el id a `uncoveredEdgeIds`. Devuelve un `RoadGraph` nuevo. Solo cambia `level`.

### Mapa de requisitos a componentes

| Requisito | Componente |
|---|---|
| 1.1 a 1.8 | `buildOverpassQuery`, `parseOverpass`, `speedFromTags`, `heightFromTags`, `fetch-chiclayo.ts` |
| 2.1 a 2.9 | `buildRoadGraph`, `geo.ts` |
| 3.1 a 3.5 | `indexGraph`, `getNode`, `getEdge`, `outgoingEdges`, `nearestNode` |
| 4.1 a 4.6 | `buildGrid`, `cellIdAt`, `locateCell`, `edgeMidpoint`, `linkEdgesToCells` |
| 5.1 a 5.6 | `applyDepressions` |
| 6.1 a 6.4 | `serializeDataset`, `loadDataset` |
| 7.1 a 7.6 | `weatherUrl`, `parseWeatherCache`, `fetch-weather.ts` |
| 8.1 a 8.8 | `simulateFlood` |
| 9.1 a 9.5 | `depthToLevel`, `levelLabel` |
| 10.1 a 10.5 | `applyFloodToGraph`, `isBlocked` |
| 11.1 a 11.10 | Todo `/src/engine`, regla de lint, prueba de escaneo y prueba de rendimiento |

## Data Models

- `DatasetBase`, `Grid`, `RoadGraph`, `Building`, `HealthFacility`, `DepressionZone`, `WeatherSeries`, `ClimateScenario`: definidos arriba.
- `RoadNode`, `RoadEdge`, `GridCell`, `FloodLevel`, `LngLat`: de `src/types/domain.ts`, con los campos opcionales nuevos.
- Invariantes: `edge.from` y `edge.to` existen en `nodes`. `edge.cellId`, si existe, está en `grid.cells`. `waterDepthM >= 0`. En una grilla simulada, `level === depthToLevel(waterDepthM)`.
- Formato de `public/data/chiclayo-base.json`: objeto con `schemaVersion`, `generatedAt`, `bbox`, `graph` (`nodes`, `edges`, `rejected`), `grid` (`rows`, `cols`, `cellSizeM`, `cells`), `buildings` y `healthFacilities`.

## Error Handling

| Condición | Resultado |
|---|---|
| Overpass sin respuesta, error HTTP o cuerpo no interpretable | El script sale con código 1 y no sobrescribe `chiclayo-base.json` |
| Open-Meteo sin respuesta o respuesta inválida | El script sale con código 1 y conserva la caché previa |
| Segmento con menos de 2 vértices o fuera de WGS84 | Se omite y se registra en `rejected` |
| Ningún segmento válido | `EMPTY_GRAPH` |
| Bbox inválido o tamaño de celda no positivo | `INVALID_BBOX` |
| Zona de depresión con radio no positivo o factor negativo | `INVALID_ZONE` |
| Dataset fuera de esquema, versión no soportada o `cellId` inexistente | `INVALID_DATASET` |
| Caché de clima sin series, de distinta longitud, o con valores negativos o no numéricos | `INVALID_WEATHER` |
| Escenario con valores negativos, saturación fuera de [0, 1] o series de distinta longitud | `INVALID_SCENARIO` |
| Id de nodo o arista inexistente | `undefined` o lista vacía, sin excepción |
| Arista sin `cellId` | Nivel 1 y su id en `uncoveredEdgeIds` |

## Testing Strategy

Herramientas: Vitest y `fast-check`. Cada propiedad corre al menos 100 iteraciones (`numRuns: 100`). Cada prueba lleva el comentario `Feature: 01-grafo-inundacion, Property N: <texto>`.

Pruebas de propiedades: una por cada propiedad de abajo. Pruebas de ejemplo e integración:

- La consulta de Overpass contiene el bbox y las clases de vía (1.1). Las URL de Open-Meteo contienen las variables esperadas (7.1).
- Los scripts, con `fetch` simulado y un directorio temporal: escriben el archivo en éxito (1.7, 7.2) y conservan el archivo previo con código 1 en fallo (1.8, 7.3).
- Grafo vacío (2.9), desempate lexicográfico en `nearestNode` (3.4), `cellId` inexistente en el dataset (6.4) y los campos obligatorios del JSON serializado (6.1).
- Etiquetas con "estimado" para los tres niveles (9.5). El requisito 9.4 se cumple por el diseño de la API.
- Escaneo estático de `/src/engine`: sin imports de `react`, `react-dom`, `maplibre-gl` ni módulos de red, y sin `Math.random`, `Date.now`, `new Date` ni `fetch` (11.4 a 11.9). Se refuerza con una regla de ESLint.
- Rendimiento: 10 000 celdas con 72 horas con umbral holgado para evitar falsos fallos en CI (11.10).

Generadores: segmentos en el entorno de Chiclayo (lng −79,9 a −79,8, lat −6,8 a −6,7) más algunos inválidos, grillas pequeñas (hasta 20 × 20 celdas), zonas de depresión, series horarias de hasta 72 horas, etiquetas de OSM con y sin `maxspeed`, `height` y `building:levels`, y JSON mutados para los casos inválidos.

## Correctness Properties

*Una propiedad es una característica que debe cumplirse en todas las ejecuciones válidas del sistema. Es un enunciado formal sobre lo que el sistema debe hacer y sirve de puente entre los requisitos legibles y la verificación automática.*

### Property 1: Clasificación de elementos de Overpass

*For any* respuesta de Overpass generada con elementos de vías, edificios y centros de salud, `parseOverpass` coloca cada elemento en la categoría que corresponde a sus etiquetas, y la suma de elementos clasificados no supera el total de la entrada.

**Validates: Requirements 1.2**

### Property 2: Altura y velocidad derivadas de las etiquetas

*For any* conjunto de etiquetas, `heightFromTags` devuelve `height` si es numérico, y si no devuelve `building:levels × 3`, y si no devuelve ninguna altura. `speedFromTags` devuelve el valor de `maxspeed` cuando es interpretable, y si no devuelve el de la tabla por clase de vía, y el resultado es siempre mayor que cero.

**Validates: Requirements 1.3, 1.4, 1.5, 1.6**

### Property 3: Un nodo por coordenada extrema distinta

*For any* lista de segmentos válidos, el grafo tiene exactamente un `RoadNode` por cada coordenada extrema distinta, y dos extremos con la misma coordenada comparten nodo.

**Validates: Requirements 2.1, 2.2**

### Property 4: Longitud, identificadores y velocidad de las aristas

*For any* grafo construido, `lengthM` de cada arista es igual, con tolerancia de punto flotante, a la suma de distancias haversine entre vértices consecutivos de su geometría. Todos los ids de arista son distintos y cada arista tiene la `baseSpeedKmh` de su segmento de origen.

**Validates: Requirements 2.3, 2.4, 2.5**

### Property 5: Aristas dirigidas según el sentido

*For any* lista de segmentos válidos, el número de aristas es igual al número de segmentos de sentido único más el doble de los bidireccionales, y cada segmento bidireccional produce una arista directa y una inversa con geometría invertida.

**Validates: Requirements 2.6, 2.7**

### Property 6: Partición entre tramos aceptados y rechazados

*For any* mezcla de segmentos válidos e inválidos con al menos un válido, cada inválido aparece en `rejected` con un motivo, ningún válido aparece en `rejected`, y aceptados más rechazados suman el total.

**Validates: Requirements 2.8**

### Property 7: Consultas por identificador

*For any* grafo construido, `getNode` devuelve cada nodo existente, `outgoingEdges` de un nodo devuelve exactamente las aristas con ese `from`, y para ids inexistentes `getNode`, `getEdge` y `outgoingEdges` devuelven `undefined` o lista vacía sin lanzar excepción.

**Validates: Requirements 3.1, 3.2, 3.5**

### Property 8: Nodo más cercano equivale a la búsqueda de referencia

*For any* grafo y coordenada, `nearestNode` devuelve el mismo nodo que una búsqueda lineal de referencia con menor distancia haversine y desempate por menor `id` lexicográfico.

**Validates: Requirements 3.3**

### Property 9: La grilla cubre el cuadrante con ids únicos

*For any* bbox válido, la grilla tiene `rows × cols` celdas de 100 m, cada par (fila, columna) aparece una vez, todos los ids son distintos, y toda coordenada dentro del bbox pertenece a alguna celda según `locateCell`.

**Validates: Requirements 4.1, 4.2**

### Property 10: Vinculación de aristas a la celda de su punto medio

*For any* grafo y grilla, cada arista cuyo punto medio cae dentro de la grilla recibe el `cellId` de la celda que lo contiene, calculado por una referencia independiente. Cada arista cuyo punto medio queda fuera no recibe `cellId` y su id aparece en `uncoveredEdgeIds`.

**Validates: Requirements 4.3, 4.4**

### Property 11: Vincular no muta y preserva la estructura

*For any* grafo y grilla, tras `linkEdgesToCells` el grafo de entrada es profundamente igual a una copia previa, y cada arista devuelta conserva `id`, `from`, `to`, `geometry` y `lengthM`.

**Validates: Requirements 4.5**

### Property 12: Entradas inválidas devuelven error tipado

*For any* bbox con límites invertidos o no finitos, *for any* zona con radio menor o igual a cero o factor negativo, y *for any* escenario con precipitación negativa, saturación fuera de [0, 1], drenaje negativo, series de distinta longitud o valores no finitos, la operación correspondiente devuelve el error tipado `INVALID_BBOX`, `INVALID_ZONE` o `INVALID_SCENARIO` y no lanza excepción.

**Validates: Requirements 4.6, 5.6, 8.8**

### Property 13: Factor de depresión igual al de referencia y acotado

*For any* grilla y lista de zonas válidas, el factor de cada celda es igual al máximo, entre las zonas, de `maxFactor × (1 − d / radiusM)` para `d < radiusM` (0 si ninguna), es mayor o igual a cero, es cero fuera de todos los radios y es mayor que cero y menor o igual al `maxFactor` de la zona que lo origina cuando el centro de la celda está dentro de algún radio.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 14: El factor no aumenta con la distancia

*For any* zona única y dos celdas con el centro de la primera a menor o igual distancia del centro de la zona que la segunda, el factor de la primera es mayor o igual que el de la segunda.

**Validates: Requirements 5.5**

### Property 15: Ida y vuelta del Dataset_Base

*For any* `DatasetBase` válido, `loadDataset(JSON.parse(serializeDataset(d)))` devuelve un dataset profundamente igual a `d`.

**Validates: Requirements 6.2**

### Property 16: Datasets inválidos devuelven error tipado

*For any* JSON de dataset al que se le elimina un campo obligatorio, se le cambia el tipo de un campo o se le asigna una versión de esquema distinta de 1, `loadDataset` devuelve `INVALID_DATASET` e indica el campo o la versión inválidos.

**Validates: Requirements 6.3**

### Property 17: Normalización de la saturación

*For any* caché de clima válida, `parseWeatherCache` devuelve series de la misma longitud que la entrada, con saturación en [0, 1] para cada hora, y una humedad de suelo mayor o igual produce una saturación mayor o igual.

**Validates: Requirements 7.4**

### Property 18: Cachés de clima inválidas devuelven error

*For any* caché de clima sin una de las series, con series de longitudes distintas, o con algún valor de precipitación negativo o no numérico, `parseWeatherCache` devuelve `INVALID_WEATHER`.

**Validates: Requirements 7.5, 7.6**

### Property 19: Profundidades no negativas y lluvia cero sin agua

*For any* grilla y escenario válido, la simulación devuelve una profundidad mayor o igual a cero para cada celda de entrada, y si la precipitación es cero en todas las horas todas las profundidades son cero.

**Validates: Requirements 8.1, 8.2, 8.3**

### Property 20: Monotonía respecto de precipitación, saturación y drenaje

*For any* grilla y dos escenarios que difieren solo en que cada hora de uno tiene precipitación mayor o igual, cada celda tiene profundidad mayor o igual en ese escenario. *For any* par que difiere solo en que cada hora de uno tiene saturación mayor o igual, ocurre lo mismo. *For any* par que difiere solo en que uno tiene mayor drenaje, cada celda tiene profundidad menor o igual en el de mayor drenaje.

**Validates: Requirements 8.4, 8.5, 8.6**

### Property 21: Más depresión implica más profundidad

*For any* grilla simulada y dos celdas A y B con factor de depresión de A mayor o igual que el de B, la profundidad de A es mayor o igual que la de B.

**Validates: Requirements 8.7**

### Property 22: Clasificación de nivel por umbrales

*For any* profundidad no negativa, `depthToLevel` devuelve 1 si es menor que 0,15, 2 si es mayor o igual que 0,15 y menor que 0,30, y 3 si es mayor o igual que 0,30, incluidos los valores exactos de cada umbral. En toda grilla simulada el `level` de cada celda es `depthToLevel` de su profundidad.

**Validates: Requirements 9.1, 9.2, 9.3**

### Property 23: Nivel de arista igual al de su celda

*For any* grafo vinculado y grilla simulada, el `level` de cada arista con `cellId` es el `level` de esa celda, una arista está bloqueada si y solo si su `level` es 3, y una arista sin `cellId` tiene `level` 1 y su id aparece en `uncoveredEdgeIds`.

**Validates: Requirements 10.1, 10.2, 10.3**

### Property 24: Propagar niveles no muta y preserva la estructura

*For any* grafo vinculado y grilla simulada, tras `applyFloodToGraph` el grafo de entrada es profundamente igual a una copia previa, y cada arista devuelta conserva `id`, `geometry`, `lengthM`, `baseSpeedKmh` y `cellId`.

**Validates: Requirements 10.4, 10.5**

### Property 25: Determinismo

*For any* entrada válida, ejecutar dos veces `buildRoadGraph`, o la cadena `buildGrid`, `applyDepressions` y `linkEdgesToCells`, o `simulateFlood` con la misma grilla y el mismo escenario, produce resultados profundamente iguales con los mismos ids.

**Validates: Requirements 11.1, 11.2, 11.3**
