---
inclusion: always
---

# Estructura del repositorio CotaCero 3D

Capas, de la más pura a la más acoplada. Una capa solo importa de las que están encima.

1. `src/types/domain.ts`: tipos del dominio (`FloodLevel`, `RoadEdge`, `IncidentReport`, `RouteResult`, `PumpPlacement`). Sin lógica.
2. `src/engine/`: motor matemático puro (M0–M3). Sin React, DOM, `window`, `localStorage`, `fetch`, MapLibre ni AWS SDK. Determinista y offline. `purity.test.ts` lo vigila.
   - `graph/`: grafo vial (`buildRoadGraph`, `nearestNode`).
   - `data/`: Overpass, grilla de 100 m, 5 zonas críticas de referencia (`depressions.ts`), dataset y clima.
   - `floodEngine.ts` (M1, balance hídrico), `dijkstra.ts` + `routingCore.ts` (M2, multi-perfil), `greedyPumps.ts` (M3, voraz con Dijkstra inverso multi-origen).
   - API pública: `src/engine/index.ts`. Fuera del motor, importar solo desde ahí.
3. `src/data/engine/`: integración del motor con el visor, también sin React. Arma el `SimulationSnapshot` (`engineDataSource.ts`), corre en un Worker (`engine.worker.ts`, `engineFeed.ts`), calcula escenarios, indicadores Antes/Después, plan de motobombas y ruta táctica (`tacticalRoute.ts`).
4. `src/data/simulated/`: contrato del snapshot (`types.ts`) y respaldo sintético si el motor no carga.
5. `src/features/triaje/` (M4) y `src/features/alertas/` (M5): sensor ciudadano, cola COER, boletines. Local-first con `useSyncExternalStore`. El adaptador Amplify se carga solo si existe `amplify_outputs.json`.
6. `src/ui/`: visor React.
   - `state/`: `viewerState.ts` (reducer puro), `ViewerProvider.tsx` (contexto, consulta al motor, bloqueos por reporte), `useEngineSession.ts` (carga de datos).
   - `map/`: MapLibre. `useMapLibre` (estilo OpenFreeMap con respaldo local sin conexión), `useBuildingsLayer` (edificios OSM), `useEngineLayers` (vías por nivel, rutas, zonas, halos), `useMapMarkers` (marcadores HTML).
   - `hud/`: `TopBar`, `TimelineDock`, `SidePanel` y `tabs/` (Operador: Motobombas, Rutas, Triaje, Alertas; Ciudadano: Mapa y alertas, Reportar aniego).
   - `lib/`: formato, niveles, hitos (`landmarks.ts`), zonas críticas, estilo de edificios.
7. `src/App.tsx`: shell por zonas fijas (barra superior + columna del mapa + panel de 380 px; panel inferior en móvil).
8. `amplify/`: backend Amplify Gen 2 (auth, data, storage, Lambda `clasificar-foto` con `us.amazon.nova-lite-v1:0`). No desplegado.
9. `scripts/`: descarga de OSM y clima (`fetch:data`, `fetch:weather`). Generan `public/data/chiclayo-base.json` y `public/data/open-meteo-cache.json`.

## Contratos de datos

- `public/data/chiclayo-base.json` (`DatasetBase`, esquema v1): `graph.nodes` (1341), `graph.edges` (1666), `grid` (56×67 celdas de 100 m), `buildings` (2074 huellas OSM), `healthFacilities` (30). Elevación 0 m en todo el dataset: no hay DEM.
- `public/data/open-meteo-cache.json`: 48 h de precipitación y humedad del suelo en caché (`WeatherSeries`).
- Las coordenadas son siempre `[lng, lat]` (WGS84).

## Reglas al agregar código

- Nada nuevo en `src/engine/` puede depender de React, DOM o red.
- La UI no muestra centímetros exactos: solo Nivel 1/2/3 con rangos "15–30 cm estimado" y "mayor a 30 cm estimado".
- Las pruebas van junto al módulo (`*.test.ts`). Las que leen el dataset real se llaman `*.realDataset.test.ts`.
