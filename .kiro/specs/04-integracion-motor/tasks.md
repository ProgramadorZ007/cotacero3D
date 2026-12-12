# Implementation Plan: Integración del Motor (04-integracion-motor)

## Overview

El diseño usa TypeScript estricto en todo el proyecto (React 19 en la UI, TypeScript puro en `src/data/engine/`), así que todas las tareas se implementan en TypeScript sin `any`. El orden sigue las capas del diseño:

1. Contrato extendido del Snapshot y ajuste de la Fuente_Simulada.
2. Dataset_Mini de pruebas y carga asíncrona de los datos reales.
3. Contexto del Motor, mapeo de clima y niveles por tramo.
4. Plan de motobombas con caché.
5. Indicadores, ruta de ambulancia y boletines.
6. Ensamblaje de la Fuente_Motor síncrona.
7. Alimentadores (síncrono, en línea, Worker) y sesión de datos en la UI.
8. Integración con `ViewerProvider`, triaje y HUD.
9. Capas del mapa y leyenda.
10. Verificación final.

Cada tarea construye sobre la anterior; no hay código huérfano. Las pruebas de propiedades usan fast-check con Vitest, mínimo 100 iteraciones, con el comentario `Feature: 04-integracion-motor, Property N: ...`. Las tareas de prueba van como sub-tareas marcadas con `*` y no se implementan como tareas separadas.

## Tasks

- [x] 1. Extender el contrato del Snapshot y preparar los datos de prueba
  - [x] 1.1 Añadir `edgeLevels` y `ambulanceDestinationName` a `SimulationSnapshot`
    - Editar `src/data/simulated/types.ts`: añadir `edgeLevels: ReadonlyMap<EdgeId, FloodLevel>` (solo niveles 2 y 3) y `ambulanceDestinationName?: string`
    - _Requirements: 2.3, 2.4_

  - [x] 1.2 Poblar `edgeLevels` en la Fuente_Simulada
    - Editar `src/data/simulated/simulatedDataSource.ts` para incluir en `edgeLevels` los tramos de `FIXTURE_EDGES` cuyo nivel calculado es 2 o 3
    - _Requirements: 2.5_

  - [ ]* 1.3 Escribir prueba de propiedades para `edgeLevels` de la Fuente_Simulada
    - Archivo: `src/data/simulated/edgeLevels.test.ts`
    - **Property 4: `edgeLevels` de la Fuente_Simulada coincide con sus fixtures**
    - **Validates: Requirements 2.5**

  - [x] 1.4 Crear el Dataset_Mini de pruebas
    - Archivo: `src/data/engine/testing/miniDataset.ts`
    - Grilla 8×8 con `buildGrid`, grafo reticular con nombres de vía repetidos por fila, 20 edificios, 3 hospitales y 2 clínicas, `WeatherSeries` de 48 horas con lluvia moderada
    - Exportar también una lista pequeña de `EdgeId` válidos del dataset para generadores de fast-check
    - _Requirements: 12.7_

- [x] 2. Implementar la carga asíncrona de datos
  - [x] 2.1 Crear `src/data/engine/loadEngineData.ts`
    - Definir `FetchJson`, `LOAD_TIMEOUT_MS`, `DATASET_URL`, `WEATHER_URL` y `loadEngineData(fetchJson, timeoutMs?)`
    - Solicitar ambos archivos en paralelo con un único `AbortController` y temporizador de 20 000 ms
    - Validar con `loadDataset` y `parseWeatherCache`; convertir cualquier fallo (red, HTTP, JSON, validación) en `err("mensaje en español")` sin lanzar
    - _Requirements: 1.1, 1.2, 1.5, 1.6, 1.7, 1.8_

  - [ ]* 2.2 Escribir prueba de propiedades para la carga robusta
    - Archivo: `src/data/engine/loadEngineData.property.test.ts`
    - **Property 1: Carga robusta de datos externos**
    - **Validates: Requirements 1.2, 1.7, 1.8**

  - [ ]* 2.3 Escribir pruebas unitarias de `loadEngineData`
    - Archivo: `src/data/engine/loadEngineData.test.ts`
    - Cubrir éxito con ambos archivos válidos, fallo de red, estado HTTP no exitoso y tiempo agotado con un `fetchJson` simulado
    - _Requirements: 1.1, 1.5, 1.6_

- [x] 3. Implementar el mapeo de clima y el contexto del Motor
  - [x] 3.1 Crear `src/data/engine/scenarios.ts`
    - Definir `DRAINAGE_MM_H`, `SERIES_HOURS` y `climateFor(scenario, hour, weather)` con las fórmulas de `tormenta-moderada` y `nino-costero` y el prefijo real para `pronostico-48h`
    - Normalizar `hour` a entero en [0, 48]
    - _Requirements: 3.1, 3.2, 3.3_

  - [ ]* 3.2 Escribir prueba de propiedades para el contrato de `climateFor`
    - Archivo: `src/data/engine/scenarios.contract.test.ts`
    - **Property 7: Contrato de `climateFor`**
    - **Validates: Requirements 3.1, 3.2, 3.3**

  - [ ]* 3.3 Escribir prueba de propiedades para la monotonía de la serie en la hora
    - Archivo: `src/data/engine/scenarios.monotonic.test.ts`
    - **Property 8: Monotonía de la serie climática en la hora**
    - **Validates: Requirements 3.4**

  - [ ]* 3.4 Escribir prueba de propiedades para la aceptación de `simulateFlood`
    - Archivo: `src/data/engine/scenarios.acceptedByEngine.test.ts`
    - **Property 10: `climateFor` siempre produce una serie aceptada por `simulateFlood`**
    - **Validates: Requirements 3.9**

  - [x] 3.5 Crear `src/data/engine/types.ts`
    - Definir `SnapshotQuery`, `RoadNetwork`, `EngineContext`, `FeedState`, `SnapshotFeed`, `EngineDeps`
    - _Requirements: 2.1, 2.2_

  - [x] 3.6 Crear `src/data/engine/engineContext.ts`
    - Implementar `createEngineContext(dataset, weather, network?)`: `network`, `demand = deriveDemand(dataset)`, `baseNodeId` con `nearestNode` al centro `[-79.8409, -6.7714]`, `hospitals` (solo `kind === 'hospital'`, o todos los establecimientos de salud si no hay ninguno), `baseline` (`optimizePumps` con `pumpCount: 0` en Nivel 1 puro y `findSafeRoute` con `targets` en Nivel 1 puro) y `routedCellIds`
    - _Requirements: 5.3, 6.5, 8.2_

  - [ ]* 3.7 Escribir prueba unitaria del contexto sobre el Dataset_Mini
    - Archivo: `src/data/engine/engineContext.test.ts`
    - Verificar `baseline.connectedPopulation` contra `optimizePumps` directo en Nivel 1 puro, y el caso sin hospitales de tipo `hospital` (usa todos los establecimientos de salud)
    - _Requirements: 5.3, 6.5_

- [x] 4. Implementar niveles por tramo
  - [x] 4.1 Crear `src/data/engine/edgeLevels.ts`
    - Implementar `edgeLevelsFor(graph, grid, levels)` con `applyFloodToGraph` sobre una grilla con los niveles dados, devolviendo `levelByEdge` completo y `sparse` (solo Nivel 2 y 3)
    - _Requirements: 2.3_

  - [ ]* 4.2 Escribir prueba de propiedades para `edgeLevels` solo con Nivel 2 o 3
    - Archivo: `src/data/engine/edgeLevels.sparse.test.ts`
    - **Property 3: `edgeLevels` contiene solo tramos en Nivel 2 o 3**
    - **Validates: Requirements 2.3**

  - [ ]* 4.3 Escribir prueba de propiedades para la monotonía del nivel con la hora
    - Archivo: `src/data/engine/edgeLevels.monotonic.test.ts`
    - **Property 9: Monotonía del nivel de cada tramo con la hora**
    - **Validates: Requirements 3.5**

  - [ ]* 4.4 Escribir prueba de propiedades para la independencia de `edgeLevels` respecto a los bloqueos
    - Archivo: `src/data/engine/edgeLevels.blockedIndependence.test.ts`
    - **Property 34: `edgeLevels` no depende de los tramos bloqueados**
    - **Validates: Requirements 10.8**

- [x] 5. Implementar el plan de motobombas con caché
  - [x] 5.1 Crear `src/data/engine/pumpPlan.ts`
    - Implementar `planSignature`, `createPlanCache(maxEntries)` con política LRU, `drainCells(levels, placements, k)` y `toPumpPlacements(placements, k, ctx)`
    - Implementar `getPlan(ctx, deps, levels, blockedEdgeIds)`: calcula la firma, reutiliza del caché o llama `optimizePumps` con `pumpCount = MAX_PUMPS`; convierte un `err` del Motor en `Error` en español
    - _Requirements: 2.9, 4.1, 4.3, 4.4, 4.5, 8.9_

  - [ ]* 5.2 Escribir prueba de propiedades para la caché LRU
    - Archivo: `src/data/engine/pumpPlan.cache.test.ts`
    - **Property 22: Caché LRU de planes de motobombas**
    - **Validates: Requirements 8.9**

  - [ ]* 5.3 Escribir prueba de propiedades para la conversión a `PumpPlacement`
    - Archivo: `src/data/engine/pumpPlan.placement.test.ts`
    - **Property 12: Conversión de colocación a `PumpPlacement`**
    - **Validates: Requirements 4.5**

  - [ ]* 5.4 Escribir prueba basada en modelo contra `optimizePumps` directo
    - Archivo: `src/data/engine/pumpPlan.model.test.ts`
    - **Property 11: El plan cacheado coincide con el optimizador directo para todo K**
    - **Validates: Requirements 4.2, 4.6, 4.8**

  - [ ]* 5.5 Escribir pruebas unitarias de reutilización del plan
    - Archivo: `src/data/engine/pumpPlan.reuse.test.ts`
    - Contar invocaciones de un `optimizePumps` inyectado: no se repite al cambiar solo K, y se reutiliza entre dos horas con los mismos niveles de celda con tramos y los mismos bloqueos
    - _Requirements: 4.3, 4.4_

- [x] 6. Implementar indicadores, ruta de ambulancia y boletines
  - [x] 6.1 Crear `src/data/engine/indicators.ts`
    - Implementar `buildIndicators({ ctx, plan, k, beforeLevels, afterLevels, beforeEdgeLevels, afterEdgeLevels, blockedEdgeIds })` con las fórmulas de población, hospitales alcanzables (`findSafeRoute` con `targets`) y vías en Nivel 3 unidas a bloqueos, acotadas a `[0, max]`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9_

  - [ ]* 6.2 Escribir prueba de propiedades para la coherencia aritmética de los indicadores
    - Archivo: `src/data/engine/indicators.coherence.test.ts`
    - **Property 13: Coherencia aritmética de los indicadores Antes/Después**
    - **Validates: Requirements 5.2, 5.4, 5.5**

  - [ ]* 6.3 Escribir prueba de propiedades para rango, monotonía en K y estabilidad
    - Archivo: `src/data/engine/indicators.monotonic.test.ts`
    - **Property 14: Rango, monotonía en K y estabilidad de Antes/máximo**
    - **Validates: Requirements 5.6, 5.7, 5.8, 5.9**

  - [ ]* 6.4 Escribir prueba de propiedades para la monotonía al agregar bloqueos
    - Archivo: `src/data/engine/indicators.blockedMonotonic.test.ts`
    - **Property 33: Agregar tramos bloqueados no mejora la conectividad**
    - **Validates: Requirements 10.7**

  - [x] 6.5 Crear `src/data/engine/ambulanceRoute.ts`
    - Implementar `buildAmbulanceRoute({ ctx, afterLevels, blockedEdgeIds })`: `findSafeRoute` por cada hospital candidato (con `targets` solo en la primera llamada), selección por menor tiempo con desempate por menor id de nodo, destino en línea recta si ninguno es alcanzable, y `ambulanceDestinationName`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.6, 6.7_

  - [ ]* 6.6 Escribir prueba basada en modelo para la selección de hospital
    - Archivo: `src/data/engine/ambulanceRoute.selection.test.ts`
    - **Property 15: Selección del hospital de ruta más corta**
    - **Validates: Requirements 6.2**

  - [ ]* 6.7 Escribir prueba de propiedades para la ruta hallada sin Nivel 3 ni bloqueos
    - Archivo: `src/data/engine/ambulanceRoute.avoidsBlocked.test.ts`
    - **Property 16: La ruta hallada evita Nivel 3 y tramos bloqueados**
    - **Validates: Requirements 6.3**

  - [ ]* 6.8 Escribir prueba de propiedades para el nombre del hospital destino
    - Archivo: `src/data/engine/ambulanceRoute.name.test.ts`
    - **Property 17: Nombre del hospital destino**
    - **Validates: Requirements 6.7**

  - [ ]* 6.9 Escribir pruebas unitarias de casos límite de ruta
    - Archivo: `src/data/engine/ambulanceRoute.edgeCases.test.ts`
    - Ningún hospital alcanzable (todas las celdas en Nivel 3), sin hospitales de tipo `hospital`, sin establecimientos de salud (`route: null`)
    - _Requirements: 6.4, 6.5, 6.6_

  - [x] 6.10 Crear `src/data/engine/bulletins.ts`
    - Implementar `buildBulletins(ctx, edgeLevels, hour, baseMs)`: agrupación por nombre de vía, mensaje en español con "estimado"/"estimada", límite de 12, orden por nivel descendente y nombre, `issuedAt` en ISO 8601
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [ ]* 6.11 Escribir prueba de propiedades para el nivel máximo del escenario
    - Archivo: `src/data/engine/bulletins.maxLevel.test.ts`
    - **Property 18: Nivel máximo del escenario**
    - **Validates: Requirements 7.1**

  - [ ]* 6.12 Escribir prueba de propiedades para la agrupación de boletines
    - Archivo: `src/data/engine/bulletins.grouping.test.ts`
    - **Property 19: Agrupación de boletines por vía**
    - **Validates: Requirements 7.2**

  - [ ]* 6.13 Escribir prueba de propiedades para el límite y orden de boletines
    - Archivo: `src/data/engine/bulletins.order.test.ts`
    - **Property 20: Límite y orden de los boletines**
    - **Validates: Requirements 7.3**

  - [ ]* 6.14 Escribir prueba de propiedades para la fecha de emisión
    - Archivo: `src/data/engine/bulletins.issuedAt.test.ts`
    - **Property 21: Fecha de emisión del boletín**
    - **Validates: Requirements 7.4**

  - [ ]* 6.15 Escribir prueba de propiedades para el etiquetado de cifras estimadas
    - Archivo: `src/data/engine/estimatedLabels.test.ts`
    - **Property 36: Etiquetado de cifras nuevas como estimadas**
    - **Validates: Requirements 7.5, 11.4**

  - [ ]* 6.16 Escribir prueba de propiedades para la ausencia de centímetros y `waterDepthM`
    - Archivo: `src/data/engine/noCentimeters.test.ts`
    - **Property 35: Ausencia de centímetros fuera de las descripciones fijas**
    - **Validates: Requirements 11.3**

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Ensamblar la Fuente_Motor síncrona
  - [x] 8.1 Crear `src/data/engine/engineDataSource.ts`
    - Implementar `createEngineSimulator(ctx, deps?)` con `snapshot(query)`: normaliza, calcula clima y niveles, obtiene el plan, calcula indicadores, ruta y boletines, arma `maxLevel`, `incidents: []` y un caché de 16 Snapshots por clave `(escenario, hora, K, firma de bloqueos)`
    - Implementar `createEngineDataSource(simulator, blockedEdgeIds?)` como adaptador a `SimulationDataSource`
    - _Requirements: 2.1, 2.2, 2.6, 2.7, 2.8, 4.1_

  - [ ]* 8.2 Escribir prueba de propiedades para la forma completa del Snapshot
    - Archivo: `src/data/engine/engineDataSource.shape.test.ts`
    - **Property 2: Forma completa del Snapshot del Motor**
    - **Validates: Requirements 2.1, 2.4, 5.1**

  - [ ]* 8.3 Escribir prueba de propiedades para el determinismo
    - Archivo: `src/data/engine/engineDataSource.determinism.test.ts`
    - **Property 5: Determinismo de la Fuente_Motor**
    - **Validates: Requirements 2.6, 2.8**

  - [ ]* 8.4 Escribir prueba de propiedades para la normalización de hora y K
    - Archivo: `src/data/engine/engineDataSource.normalization.test.ts`
    - **Property 6: Normalización de hora y K fuera de rango**
    - **Validates: Requirements 2.7**

  - [ ]* 8.5 Escribir prueba unitaria de error del Motor
    - Archivo: `src/data/engine/engineDataSource.error.test.ts`
    - Una entrada fabricada que hace que `optimizePumps` o `findSafeRoute` devuelvan `err` produce un `Error` con mensaje en español que incluye el `kind`
    - _Requirements: 2.9_

  - [x] 8.6 Fijar y documentar las constantes de escenarios sintéticos sobre el dataset real
    - Archivo de prueba: `src/data/engine/scenarios.realDataset.test.ts`
    - Cargar `public/data/chiclayo-base.json` y `public/data/open-meteo-cache.json`, calcular el Snapshot en hora 0 (todos Nivel 1 para escenarios sintéticos), hora 48 de `tormenta-moderada` (al menos un tramo en Nivel 2 o 3, menos del 25 % en Nivel 3) y hora 48 de `nino-costero` (al menos un tramo en Nivel 3, y Nivel 2 más Nivel 3 mayor o igual que en `tormenta-moderada`); ajustar las constantes de `scenarios.ts` hasta que se cumplan
    - _Requirements: 3.6, 3.7, 3.8_

- [x] 9. Implementar los Alimentadores
  - [x] 9.1 Crear `src/data/engine/syncFeed.ts`
    - Implementar `createSyncFeed(source, initialQuery)` que calcula de forma síncrona en `request` y publica solo cuando el Snapshot cambia
    - _Requirements: 8.10_

  - [x] 9.2 Crear `src/data/engine/workerProtocol.ts` y `src/data/engine/engine.worker.ts`
    - Definir `ToWorker` y `FromWorker`
    - Implementar la carcasa del Worker: `init` construye el `EngineContext` y el simulador y responde `ready`; `compute` responde `result` o `failure`
    - _Requirements: 8.1_

  - [x] 9.3 Crear `src/data/engine/engineFeed.ts`
    - Definir `ComputeRunner`, `createWorkerRunner()`, `createInlineRunner(deps?)` (asíncrono en el hilo principal) y `createEngineFeed(runner, initialSnapshot)` con la regla de una Consulta en curso y "latest-wins"
    - _Requirements: 8.3, 8.4, 8.5, 8.6, 8.7_

  - [ ]* 9.4 Escribir prueba de propiedades basada en modelo para "latest-wins"
    - Archivo: `src/data/engine/engineFeed.latestWins.test.ts`
    - **Property 23: Latest-wins del Alimentador asíncrono**
    - **Validates: Requirements 8.3, 8.4, 8.5**

  - [ ]* 9.5 Escribir pruebas unitarias de respaldo del Alimentador
    - Archivo: `src/data/engine/engineFeed.fallback.test.ts`
    - Un `createWorkerRunner` que falla al iniciar hace que se use `createInlineRunner`; un cálculo que rechaza publica `error`
    - _Requirements: 8.6, 8.7_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Integrar la sesión de datos y el triaje en el estado del Visor
  - [x] 11.1 Crear `src/ui/state/useEngineSession.ts`
    - Implementar `useEngineSession()`: fase `cargando` inicial con `EMPTY_SNAPSHOT` y red vacía; al cargar, crea el runner (Worker o en línea), `init`, `createEngineFeed` y pasa a `motor`; ante fallo de carga, crea `createSyncFeed(createSimulatedDataSource(), …)` con `FIXTURE_EDGES` y pasa a `respaldo` con `notice`; un efecto observa `feed.getState().error` y pasa a `respaldo`; limpieza con `dispose`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7, 8.7_

  - [x] 11.2 Ampliar `ViewerProvider` para recibir `session`
    - Editar `src/ui/state/ViewerProvider.tsx`: sustituir la prop `dataSource` por `session: EngineSession`; exponer `network`, `phase`, `notice` y `computing` en el contexto; leer el snapshot con `useSyncExternalStore(feed.subscribe, feed.getState)`; un efecto llama `feed.request({ scenario, hour, k, blockedEdgeIds: reportBlockedEdgeIds })` ante cualquier cambio
    - _Requirements: 2.1, 8.3, 10.5_

  - [x] 11.3 Crear `src/data/engine/network.ts` y `src/ui/state/useReportBlockedEdges.ts`
    - `projectBlockedEdges(ids, network)`: subconjunto existente en `network.edgeIds`, sin duplicados, orden ascendente
    - `useReportBlockedEdges()`: se suscribe a `useTriajeStore`, calcula `blockedEdgeIds(reports, network.edges)`, proyecta con `projectBlockedEdges` y llama `setReportBlockedEdgeIds` solo si el resultado cambió por contenido
    - _Requirements: 10.2, 10.3, 10.4, 10.6, 10.9_

  - [ ]* 11.4 Escribir prueba de propiedades para la proyección de bloqueos
    - Archivo: `src/data/engine/network.project.test.ts`
    - **Property 32: Proyección de Bloqueos_Reporte sobre la Red_Vial**
    - **Validates: Requirements 10.4**

  - [ ]* 11.5 Escribir prueba de propiedades para la sincronización con el almacén de triaje
    - Archivo: `src/ui/state/useReportBlockedEdges.sync.test.ts`
    - **Property 31: Sincronización de Bloqueos_Reporte con el almacén de triaje**
    - **Validates: Requirements 10.2**

  - [ ]* 11.6 Escribir pruebas unitarias de inicialización e integración del triaje
    - Archivo: `src/ui/state/useReportBlockedEdges.test.ts`
    - Reportes CONFIRMADOS preexistentes producen `reportBlockedEdgeIds` no vacío al montar sin acción del operador; un cambio de bloqueos dispara una nueva `feed.request` con esos bloqueos; `optimizePumps` y `findSafeRoute` reciben `blockedEdgeIds` (inspección de llamadas con un simulador instrumentado)
    - _Requirements: 10.3, 10.5, 10.6, 10.9_

- [x] 12. Conectar el HUD a la nueva sesión
  - [x] 12.1 Actualizar `TopBar`
    - Añadir el chip "Motor: datos estimados" o "Datos simulados (respaldo)" según `phase`, el texto "Cargando datos del motor…" y "Calculando…" con `role="status"`, y el aviso `notice`
    - _Requirements: 1.3, 8.3, 11.1, 11.2_

  - [x] 12.2 Actualizar `RoutesTab` y `PumpsTab`
    - `RoutesTab`: mostrar `ambulanceDestinationName` cuando está presente
    - `PumpsTab`: mostrar "Solo n de K motobombas aportan mejora estimada" cuando `pumps.length < K` y `K > 0`
    - _Requirements: 6.8, 4.7_

  - [x] 12.3 Actualizar `IncidentsTab`
    - Usar `network.edges` del `ViewerProvider` en lugar de `FIXTURE_EDGES` al pasar `edges` a `CitizenReportForm` y a `OperatorTriageQueue`
    - _Requirements: 10.1_

  - [ ]* 12.4 Escribir pruebas de componentes del HUD actualizado
    - Archivos: `TopBar.test.tsx`, `RoutesTab.test.tsx`, `PumpsTab.test.tsx` en `src/ui/hud/`
    - Cubrir los tres chips de `phase`, el aviso, el nombre del destino, la nota de motobombas insuficientes
    - _Requirements: 11.1, 11.2, 6.8, 4.7_

- [x] 13. Implementar las capas del mapa
  - [x] 13.1 Crear `src/ui/map/roadLayers.ts`
    - Implementar `roadsFeatureCollection`, `routeFeatureCollection`, `pumpsFeatureCollection`, `blockedFeatureCollection`, `diffEdgeLevels` y las funciones puras de color, opacidad y ancho por nivel, y `roadColorExpr`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6, 9.7, 9.8_

  - [ ]* 13.2 Escribir prueba de propiedades para un tramo por `RoadEdge`
    - Archivo: `src/ui/map/roadLayers.features.test.ts`
    - **Property 24: Un tramo por `RoadEdge` en la Capa_Vias**
    - **Validates: Requirements 9.1**

  - [ ]* 13.3 Escribir prueba de propiedades para el color por nivel
    - Archivo: `src/ui/map/roadLayers.color.test.ts`
    - **Property 25: Color por nivel con Nivel 1 por defecto**
    - **Validates: Requirements 9.2**

  - [ ]* 13.4 Escribir prueba de propiedades para el orden de opacidad y ancho
    - Archivo: `src/ui/map/roadLayers.style.test.ts`
    - **Property 26: Orden de opacidad y ancho por nivel**
    - **Validates: Requirements 9.3**

  - [ ]* 13.5 Escribir prueba de propiedades para la diferencia exacta de niveles
    - Archivo: `src/ui/map/roadLayers.diff.test.ts`
    - **Property 27: Diferencia exacta de niveles entre Snapshots**
    - **Validates: Requirements 9.4**

  - [ ]* 13.6 Escribir prueba de propiedades para la capa de ruta vacía
    - Archivo: `src/ui/map/roadLayers.emptyRoute.test.ts`
    - **Property 28: Capa de ruta vacía sin ruta hallada**
    - **Validates: Requirements 9.6**

  - [ ]* 13.7 Escribir prueba de propiedades para un punto por motobomba
    - Archivo: `src/ui/map/roadLayers.pumps.test.ts`
    - **Property 29: Un punto por motobomba con su ranking**
    - **Validates: Requirements 9.7**

  - [ ]* 13.8 Escribir prueba de propiedades para el filtrado de tramos bloqueados
    - Archivo: `src/ui/map/roadLayers.blocked.test.ts`
    - **Property 30: Filtrado exacto de tramos bloqueados**
    - **Validates: Requirements 9.8**

  - [ ]* 13.9 Escribir prueba unitaria de ejemplo visual de la ruta activa
    - Archivo: `src/ui/map/roadLayers.activeColor.test.ts`
    - Verificar que la ruta con `found: true` se asocia al color `ACTIVE_ROUTE_COLOR` del spec 02
    - _Requirements: 9.5_

  - [x] 13.10 Crear `src/ui/map/useEngineLayers.ts`
    - Añadir en `load`, tras la Capa_Edificios, las fuentes y capas `vias-nivel`, `bloqueos-reporte`, `ruta-ambulancia` y `motobombas`, con `promoteId: 'id'` en la fuente de vías
    - Actualizar niveles con `map.setFeatureState` usando `diffEdgeLevels`; actualizar ruta, bloqueos y motobombas con `setData`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.11_

  - [x] 13.11 Crear `src/ui/map/MapLegend.tsx`
    - Panel con estilo `FloatingPanel`: texto y color de Nivel 1, 2 y 3, símbolo de ruta y motobombas en Cyan, símbolo de bloqueo por reporte confirmado, nota "Niveles estimados con las K motobombas desplegadas"
    - _Requirements: 9.9, 9.10, 11.5, 11.6_

  - [x] 13.12 Montar `useEngineLayers` y `MapLegend` en `MapCanvas`
    - Integrar sin modificar `BuildingsLayer.tsx` ni `useBuildingsLayer.ts`
    - _Requirements: 9.11, 12.4_

  - [ ]* 13.13 Escribir pruebas de componentes de la Leyenda y del mapa
    - Archivos: `MapLegend.test.tsx`, `useEngineLayers.test.ts` en `src/ui/map/`
    - Cubrir el contenido textual de la Leyenda y que las capas nuevas se añaden tras la de edificios con `maplibre-gl` simulado
    - _Requirements: 9.9, 9.10_

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Integrar todo en `App.tsx` y configurar el Worker de Vite
  - [x] 15.1 Conectar `useEngineSession` en `App.tsx`
    - Sustituir la constante de módulo `createSimulatedDataSource()` por `useEngineSession()` y pasar `session` a `ViewerProvider`
    - _Requirements: 1.1, 2.1_

  - [x] 15.2 Configurar el Worker en `vite.config.ts` si es necesario
    - Si el formato por defecto no admite `type: 'module'` en build, fijar `worker.format: 'es'`
    - _Requirements: 8.1_

  - [ ]* 15.3 Escribir una prueba de humo del pipeline completo sobre datos reales
    - Archivo: `src/data/engine/pipeline.smoke.test.ts`
    - Cargar `public/data/chiclayo-base.json` y `public/data/open-meteo-cache.json`, construir el contexto y pedir un Snapshot por cada escenario en hora 48 y K = 10; comprobar que no lanza y que la forma es válida
    - _Requirements: 12.8_

- [x] 16. Final checkpoint - Verificación completa del proyecto
  - Ejecutar `npx tsc -b`, `npx tsc -p amplify`, `npm run lint`, `npx vitest run` y `npm run build`; confirmar que los cuatro pasan sin errores. Ensure all tests pass, ask the user if questions arise.

## Notes

- Las tareas marcadas con `*` son opcionales y pueden omitirse para un MVP más rápido; no se implementan en esta ejecución salvo que el usuario lo solicite expresamente.
- Cada tarea referencia requisitos concretos para trazabilidad.
- Las pruebas de propiedades usan fast-check, mínimo 100 iteraciones, y cada propiedad es una prueba separada en su propio archivo.
- Las propiedades que ejercitan el Motor usan el Dataset_Mini (tarea 1.4); el dataset real de Chiclayo se reserva para las tareas 8.6 y 15.3.
- Este plan no incluye despliegue en AWS ni `npx ampx sandbox`.
- No se modifican `src/engine/`, `src/data/buildings/`, `BuildingsLayer.tsx` ni `useBuildingsLayer.ts`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.4"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.1", "3.1"] },
    { "id": 4, "tasks": ["2.2", "2.3", "3.2", "3.3", "3.4", "3.5"] },
    { "id": 5, "tasks": ["3.6"] },
    { "id": 6, "tasks": ["3.7", "4.1", "5.1"] },
    { "id": 7, "tasks": ["4.2", "4.3", "4.4", "5.2", "5.3", "5.4", "5.5"] },
    { "id": 8, "tasks": ["6.1", "6.5", "6.10"] },
    {
      "id": 9,
      "tasks": [
        "6.2",
        "6.3",
        "6.4",
        "6.6",
        "6.7",
        "6.8",
        "6.9",
        "6.11",
        "6.12",
        "6.13",
        "6.14",
        "6.15",
        "6.16"
      ]
    },
    { "id": 10, "tasks": ["7"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2", "8.3", "8.4", "8.5", "8.6"] },
    { "id": 13, "tasks": ["9.1", "9.2"] },
    { "id": 14, "tasks": ["9.3"] },
    { "id": 15, "tasks": ["9.4", "9.5"] },
    { "id": 16, "tasks": ["10"] },
    { "id": 17, "tasks": ["11.1"] },
    { "id": 18, "tasks": ["11.2", "11.3"] },
    { "id": 19, "tasks": ["11.4", "11.5", "11.6"] },
    { "id": 20, "tasks": ["12.1", "12.2", "12.3", "13.1"] },
    {
      "id": 21,
      "tasks": [
        "12.4",
        "13.2",
        "13.3",
        "13.4",
        "13.5",
        "13.6",
        "13.7",
        "13.8",
        "13.9"
      ]
    },
    { "id": 22, "tasks": ["13.10"] },
    { "id": 23, "tasks": ["13.11"] },
    { "id": 24, "tasks": ["13.12"] },
    { "id": 25, "tasks": ["13.13"] },
    { "id": 26, "tasks": ["14"] },
    { "id": 27, "tasks": ["15.1", "15.2"] },
    { "id": 28, "tasks": ["15.3"] },
    { "id": 29, "tasks": ["16"] }
  ]
}
```
