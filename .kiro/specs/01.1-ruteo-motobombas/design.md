# Design Document

## Overview

M2 y M3 se implementan como funciones puras sobre `RoadGraph` y un mapa de niveles por celda. Comparten un núcleo de búsqueda (`routingCore.ts`) para que el ruteo y el optimizador usen exactamente la misma regla de costo.

## Architecture

```text
src/engine/
  routingCore.ts   # perfiles, costo de arista, red indexada, heap y búsqueda de Dijkstra
  dijkstra.ts      # findSafeRoute (M2)
  greedyPumps.ts   # optimizePumps (M3)
  demand.ts        # deriveDemand: centros de salud y población por nodo desde DatasetBase
  __tests__/       # dijkstra.test.ts, greedyPumps.test.ts
```

`errors.ts` recibe dos variantes aditivas: `UNKNOWN_NODE` e `INVALID_INPUT`.

## Components and Interfaces

### routingCore.ts

```ts
export type MobilityProfile = 'ambulance' | 'rescue_vehicle' | 'pedestrian';
export const LEVEL_2_PENALTY: Record<MobilityProfile, number>; // 1.4, 1.8, 2.5
export type CellLevels = ReadonlyMap<CellId, FloodLevel>;
export function cellLevelsFromGrid(grid: Grid): Map<CellId, FloodLevel>;
export function getRoutingNet(graph: RoadGraph): RoutingNet;   // caché en WeakMap, solo rendimiento
export function search(net, sources, cost, direction, stopAt?): SearchTree;
```

- La red indexa nodos por posición (orden del grafo) y guarda aristas salientes y entrantes. Las aristas con extremos inexistentes se ignoran.
- Costo en segundos: `lengthM / (velocidad km/h / 3,6)`. Velocidad vehicular `baseSpeedKmh ?? 30`. Peatón 5 km/h. Nivel 3 o bloqueo externo da `Infinity`. Nivel 2 multiplica por la penalización del perfil.
- El heap binario ordena por (costo, índice de nodo). Una arista solo reemplaza una distancia si la mejora estrictamente, así los empates dependen solo del orden del grafo.
- `search` en sentido `reverse` recorre aristas entrantes desde varias fuentes. Sirve para M3: una sola búsqueda desde todos los Centros_Salud da el tiempo de cada nodo hacia su centro más cercano.

### dijkstra.ts

```ts
export interface SafeRouteRequest {
  origin: NodeId; destination: NodeId;
  cellLevels: CellLevels; blockedEdgeIds: ReadonlySet<string>;
  profile: MobilityProfile; targets?: { healthCenterNodeIds; populationNodeIds };
}
export interface SafeRoute extends RouteResult {
  profile; estimatedTimeMin: number | null; baseTimeMin: number | null;
  delayMin: number | null; isolated: { healthCenterNodeIds; populationNodeIds };
}
export function findSafeRoute(graph: RoadGraph, req: SafeRouteRequest): Result<SafeRoute, EngineError>;
```

- Se hacen dos búsquedas: con el estado actual y con el estado base (todo Nivel 1, sin bloqueos). Si hay `targets`, la búsqueda actual no se detiene en el destino, y los objetivos sin distancia finita quedan en `isolated`.
- `RouteResult.maxLevel` es el máximo nivel de las aristas de la ruta.
- Si no hay ruta: `found=false`, secuencias vacías, `estimatedTimeS=0` y tiempos en minutos `null`.

### greedyPumps.ts

```ts
export interface PumpOptimizationInput {
  graph: RoadGraph; cellLevels: CellLevels; blockedEdgeIds: ReadonlySet<string>;
  healthCenterNodeIds: readonly NodeId[]; populationNodes: readonly PopulationNode[];
  pumpCount: number; profile?: MobilityProfile; // por defecto ambulance
}
export function optimizePumps(input): Result<PumpOptimizationResult, EngineError>;
```

Algoritmo:

1. Evaluar el estado: búsqueda inversa multi-fuente desde los Centros_Salud. Población conectada = suma de población de nodos con distancia finita. Tiempo ponderado = suma de población × distancia.
2. Candidatas: celdas en Nivel 2 o 3 con al menos una arista vinculada (las demás no cambian ninguna ruta). Se recorren en orden de id.
3. Para cada candidata se evalúa el estado con esa celda en Nivel 1. Ganancia = (población reconectada, ahorro de tiempo ponderado sobre nodos ya conectados). Gana la mayor ganancia en ese orden lexicográfico, luego el menor id.
4. La elegida queda en Nivel 1 y se repite. Si ninguna candidata tiene ganancia positiva se detiene.

Resumen Antes y Después:
- Población estimada conectada y Centros_Salud alcanzables (con al menos un nodo poblacional con ruta hacia ellos, una búsqueda inversa por centro).
- Tiempo promedio de traslado estimado: promedio ponderado sobre la cohorte conectada en el estado Antes, para comparar las mismas personas. Si la cohorte es vacía, es `null`.

Monotonía: drenar solo baja costos y las ubicaciones de K son prefijo de las de K+1, así que la conectividad nunca baja al aumentar K.

### demand.ts

`deriveDemand(dataset)` asigna cada centro de salud y cada edificio a su nodo más cercano (`nearestNode`). Población estimada de un edificio: `levels ?? round(heightM / 3) ?? 1` plantas × `PERSONS_PER_LEVEL` (4, ajustable y por calibrar).

## Error Handling

| Condición | Resultado |
|---|---|
| Origen o destino inexistente | `UNKNOWN_NODE` |
| K fuera de 0 a 10 o no entero; población negativa o no finita | `INVALID_INPUT` |
| Sin ruta | `found=false` |
| Centro de salud o nodo poblacional fuera del grafo | Se cuenta como aislado (M2) o se ignora en las sumas (M3) |

## Testing Strategy

Vitest con grafos pequeños construidos con `buildRoadGraph` y niveles asignados a mano por celda.

- M2: bloqueo total por Nivel 3, desvío por Nivel 2 (y que la ruta directa sea mejor si el desvío cuesta más), penalización distinta por perfil, `blockedEdgeIds`, tiempo base y retraso, aislados, nodo inexistente.
- M3: ranking correcto en un caso con ganancia conocida, K=0, K fuera de rango, monotonía para K de 0 a 10, ahorro de tiempo por celda en Nivel 2, `blockedEdgeIds` respetado, determinismo.
