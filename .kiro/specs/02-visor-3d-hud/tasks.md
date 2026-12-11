# Implementation Plan: Visor 3D con HUD (02-visor-3d-hud)

## Overview

El diseño usa TypeScript con React 19 y MapLibre GL JS, por lo que todas las tareas se implementan en TypeScript estricto, sin `any`. El orden es el siguiente:

1. Dependencias y configuración de pruebas.
2. Lógica pura, que es la que reciben las pruebas de propiedades: presentación, estado, generador de edificios y datos simulados.
3. Componentes React del HUD.
4. Mapa 3D.
5. Integración en `App.tsx`.

Cada paso se conecta con el anterior. Las dependencias de `src/ui/` hacia `src/data/` y `src/engine/` van en una sola dirección. Las pruebas de propiedades usan fast-check con Vitest, con al menos 100 iteraciones y el comentario `Feature: 02-visor-3d-hud, Property N: ...`.

## Tasks

- [x] 1. Preparar dependencias, pruebas y reglas de lint
  - [x] 1.1 Instalar las dependencias faltantes
    - Ejecutar `npm i -D fast-check @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom tsx @types/geojson`
    - `vitest` ya está en `package.json`; no reinstalarlo
    - `tsx` se usa para ejecutar `scripts/generate-buildings.ts` en Node
    - _Requirements: 11.6_

  - [x] 1.2 Configurar Vitest y los scripts de npm
    - Añadir a `vite.config.ts` el bloque `test` con `environment: 'jsdom'`, `globals: true` y `setupFiles: ['./src/test/setup.ts']`
    - Crear `src/test/setup.ts` con `@testing-library/jest-dom/vitest` y un `ResizeObserver` simulado para jsdom
    - Añadir los scripts `"test": "vitest --run"` y `"gen:buildings": "tsx scripts/generate-buildings.ts"` a `package.json`
    - Incluir `scripts/` en `tsconfig.node.json` y `src/test/` en `tsconfig.app.json` si hace falta
    - _Requirements: 11.6_

  - [x] 1.3 Añadir las reglas de ESLint de arquitectura y tipos
    - En `eslint.config.js`, activar `@typescript-eslint/no-explicit-any` como error
    - Añadir `no-restricted-imports` para `src/data/**` y `src/engine/**` que prohíba `react`, `react-dom` y `maplibre-gl`
    - _Requirements: 11.3, 11.6_

- [x] 2. Implementar funciones puras de presentación
  - [x] 2.1 Crear `src/ui/lib/levels.ts`
    - Definir `levelPresentation(level)` con `{ label: 'Nivel n', colorHex, tailwindClass, description }`
    - Usar Emerald `#10B981`, Amber `#F59E0B` y Crimson `#EF4444`
    - Descripciones: Nivel 2 "estimado 15 a 30 cm" y Nivel 3 "mayor a 30 cm"; son las únicas cifras en centímetros permitidas
    - Exportar la constante del color Cyan `#06B6D4` y la del color de edificio común `#1E293B`
    - _Requirements: 5.2, 10.3, 10.4, 10.7, 12.2, 12.3_

  - [x] 2.2 Crear `src/ui/lib/format.ts`
    - Implementar `formatHours`, `toPercent`, `formatDelta`, `estimatedLabel(value, unit, gender)` y `sortedPumpsLimit(pumps, k)`
    - Añadir `incidentLevelLabel(level)`, que incluye el texto "percepción ciudadana"
    - `formatDelta` usa el signo `−` para negativos y `"0"` para cero
    - _Requirements: 7.5, 8.6, 9.3, 9.4, 9.8, 9.9, 12.1, 12.4_

  - [x] 2.3 Crear `src/ui/lib/buildingStyle.ts`
    - Implementar `normalizeBuildingHeight(raw: unknown)`, que devuelve el valor si es un número finito mayor que 0 y `9` en cualquier otro caso
    - Implementar `buildingColor(isHospital)`
    - Exportar las expresiones de estilo `heightExpr` y `colorExpr` y un evaluador mínimo en TypeScript para compararlas en las pruebas
    - _Requirements: 3.2, 3.3, 3.4, 4.1, 4.2_

  - [ ]\* 2.4 Escribir prueba de propiedades para `levelPresentation`
    - Archivo: `src/ui/lib/levels.test.ts`
    - **Property 15: Presentación de nivel completa y sin depender solo del color**
    - **Validates: Requirements 5.2, 10.3, 10.7**

  - [ ]\* 2.5 Escribir prueba de propiedades para `formatHours`
    - Archivo: `src/ui/lib/formatHours.test.ts`
    - **Property 9: Formato de horas**
    - **Validates: Requirements 7.5**

  - [ ]\* 2.6 Escribir prueba de propiedades para `toPercent`
    - Archivo: `src/ui/lib/toPercent.test.ts`
    - **Property 10: Porcentajes enteros en [0, 100]**
    - **Validates: Requirements 9.9**

  - [ ]\* 2.7 Escribir prueba de propiedades para `formatDelta`
    - Archivo: `src/ui/lib/formatDelta.test.ts`
    - **Property 11: La diferencia lleva signo explícito**
    - **Validates: Requirements 9.3**

  - [ ]\* 2.8 Escribir prueba de propiedades para el etiquetado de cifras estimadas
    - Archivo: `src/ui/lib/estimatedLabel.test.ts`
    - **Property 14: Las cifras estimadas llevan la etiqueta**
    - **Validates: Requirements 9.4, 12.1, 12.4**

  - [ ]\* 2.9 Escribir prueba de propiedades para `normalizeBuildingHeight`
    - Archivo: `src/ui/lib/buildingHeight.test.ts`
    - Usar `fc.anything()` y comparar con la evaluación de `heightExpr`
    - **Property 1: Altura de edificio siempre válida**
    - **Validates: Requirements 3.2, 3.3**

  - [ ]\* 2.10 Escribir prueba de propiedades para `buildingColor`
    - Archivo: `src/ui/lib/buildingColor.test.ts`
    - **Property 2: Color de edificio según tipo**
    - **Validates: Requirements 3.4, 4.1, 4.2**

- [x] 3. Implementar el estado del visor
  - [x] 3.1 Crear `src/ui/state/viewerState.ts`
    - Definir `ViewerState`, `ViewerAction`, `viewerReducer` y `visibleTabs`
    - Estado inicial: `pronostico-48h`, hora 0, K 4, vista `operador`, pestaña `rutas`
    - `setHour` y `setK` truncan a entero y limitan a 0..48 y 0..10
    - `setView('ciudadano')` conserva escenario, hora y K, y pasa `motobombas` a `rutas`
    - `setTab` ignora pestañas no visibles
    - Importar `ScenarioId`, `ViewMode` y `TabId` desde `src/data/simulated/types.ts`
    - _Requirements: 5.6, 5.7, 6.3, 6.4, 6.5, 7.3, 7.4, 7.6, 8.3_

  - [ ]\* 3.2 Escribir prueba de propiedades para el cambio de vista
    - Archivo: `src/ui/state/viewSwitch.test.ts`
    - **Property 7: Cambiar de vista conserva la simulación y deja una pestaña válida**
    - **Validates: Requirements 6.3, 6.4, 6.5**

  - [ ]\* 3.3 Escribir prueba de propiedades para los rangos de los controles
    - Archivo: `src/ui/state/controlRanges.test.ts`
    - **Property 8: Los controles se mantienen en su rango**
    - **Validates: Requirements 7.4, 7.6**

  - [ ]\* 3.4 Escribir pruebas unitarias del reducer
    - Archivo: `src/ui/state/viewerState.test.ts`
    - Cubrir el estado inicial, `visibleTabs('operador')` con cuatro pestañas y `visibleTabs('ciudadano')` con tres
    - _Requirements: 5.7, 6.1, 6.3, 7.3, 7.6, 8.3_

- [x] 4. Implementar el generador sintético de edificios
  - [x] 4.1 Crear PRNG, especificaciones y tipos de edificios
    - `src/data/prng.ts` con `mulberry32(seed)`
    - `src/data/buildings/buildingSpecs.ts` con tres hospitales ilustrativos, parámetros de la malla y la semilla fija `20250101`
    - Definir `BuildingProperties`, `BuildingFeature` y `BuildingCollection`
    - _Requirements: 3.1, 4.1, 11.5_

  - [x] 4.2 Implementar `generateBuildings` en `src/data/buildings/generateBuildings.ts`
    - Malla de manzanas de ~80 m con calles de ~20 m sobre un recuadro de ~1.8 km × 1.4 km centrado en `[-79.8409, -6.7714]`
    - Cada manzana se divide en 2 × 3 lotes; algunos se omiten según el PRNG
    - Anillos cerrados y antihorarios; conversión de metros a grados con `cos(lat)`
    - Alturas: 70 % entre 6 y 12 m, 25 % entre 12 y 24 m, 5 % entre 24 y 40 m; cerca del 2 % sin `height` o con `null`
    - Los hospitales llevan `name`, `isHospital: true` y altura de 18 a 30 m; los lotes que se solapan con ellos se descartan
    - Incluir `metadata` con `generator`, `seed` y la nota "Datos sintéticos ilustrativos"
    - No usar `Math.random`
    - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.3, 11.5_

  - [x] 4.3 Crear `scripts/generate-buildings.ts` y generar el archivo estático
    - Escribir `public/data/edificios-chiclayo.geojson` con coordenadas redondeadas a 6 decimales
    - Ejecutar `npm run gen:buildings` y versionar el archivo generado
    - _Requirements: 3.1, 11.4_

  - [ ]\* 4.4 Escribir prueba de propiedades para el determinismo del generador
    - Archivo: `src/data/buildings/generateBuildings.determinism.test.ts`
    - **Property 17: Generación de edificios determinista**
    - **Validates: Requirements 3.1, 11.5**

  - [ ]\* 4.5 Escribir prueba de propiedades para la forma de los edificios generados
    - Archivo: `src/data/buildings/generateBuildings.shape.test.ts`
    - **Property 18: Edificios generados bien formados**
    - **Validates: Requirements 3.2, 3.3, 4.1, 4.3**

- [x] 5. Implementar los datos simulados
  - [x] 5.1 Crear `src/data/simulated/types.ts`
    - Definir `ScenarioId`, `ViewMode`, `TabId`, `Bulletin`, `ComparisonIndicator`, `SimulationSnapshot` y `SimulationDataSource`
    - Importar los tipos de dominio sin modificarlos
    - _Requirements: 11.1, 11.2_

  - [x] 5.2 Crear `src/data/simulated/fixtures.ts`
    - Unos 12 tramos `RoadEdge` con vulnerabilidad fija
    - Ubicaciones candidatas de motobombas, incidentes y boletines con fechas relativas a un instante base fijo
    - _Requirements: 8.5, 8.6, 8.7, 8.8, 11.2_

  - [x] 5.3 Implementar `createSimulatedDataSource` en `src/data/simulated/simulatedDataSource.ts`
    - Curva de intensidad por escenario, niveles por tramo con umbrales y `maxLevel`
    - Indicadores con `after = before + gain(K)` (o `before − reduction(K)` para vías en Nivel 3), con topes en `max` y 0
    - Ranking de motobombas recortado a K
    - Ruta de ambulancia (`RouteResult`)
    - Sin `Date.now()` ni `Math.random()`
    - _Requirements: 5.3, 8.5, 8.6, 9.1, 9.2, 9.8, 11.1, 11.2, 11.5, 12.2, 12.3_

  - [ ]\* 5.4 Escribir prueba de propiedades para el nivel máximo del snapshot
    - Archivo: `src/data/simulated/maxLevel.test.ts`
    - **Property 3: Nivel del indicador igual al máximo del snapshot**
    - **Validates: Requirements 5.3, 11.2**

  - [ ]\* 5.5 Escribir prueba de propiedades para la completitud del snapshot
    - Archivo: `src/data/simulated/snapshotShape.test.ts`
    - **Property 4: Snapshot completo para toda combinación**
    - **Validates: Requirements 11.1, 11.2**

  - [ ]\* 5.6 Escribir prueba de propiedades para el determinismo de los datos
    - Archivo: `src/data/simulated/determinism.test.ts`
    - **Property 5: Determinismo de los datos simulados**
    - **Validates: Requirements 11.5**

  - [ ]\* 5.7 Escribir prueba de propiedades para el límite de motobombas
    - Archivo: `src/data/simulated/pumpsLimit.test.ts`
    - **Property 6: El ranking de motobombas no supera K**
    - **Validates: Requirements 8.6**

  - [ ]\* 5.8 Escribir prueba de propiedades para K = 0
    - Archivo: `src/data/simulated/kZero.test.ts`
    - **Property 12: Con K = 0 no hay mejora**
    - **Validates: Requirements 9.8**

  - [ ]\* 5.9 Escribir prueba de propiedades para la monotonía de los indicadores
    - Archivo: `src/data/simulated/indicatorsMonotonic.test.ts`
    - **Property 13: Los indicadores son coherentes y monótonos en K**
    - **Validates: Requirements 9.1, 9.2, 9.7**

  - [ ]\* 5.10 Escribir prueba de propiedades para la ausencia de centímetros por celda
    - Archivo: `src/ui/lib/noCentimeters.test.ts`
    - Generar las cadenas con `format.ts` y `levelPresentation` a partir de los snapshots
    - **Property 16: Ningún texto del HUD expone centímetros por celda**
    - **Validates: Requirements 12.2, 12.3**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implementar el HUD en React
  - [x] 7.1 Crear `FloatingPanel` y `PanelErrorBoundary`
    - Archivos en `src/ui/hud/`
    - `FloatingPanel` usa `bg-slate-950/85 backdrop-blur-md border border-slate-800/80 shadow-2xl rounded-xl`
    - `PanelErrorBoundary` muestra un mensaje en español sin afectar al resto del HUD
    - _Requirements: 1.5, 10.1, 10.2_

  - [x] 7.2 Crear `ViewerProvider` en `src/ui/state/ViewerProvider.tsx`
    - Contexto con `useReducer(viewerReducer)`, `SimulationDataSource` inyectada y `useMemo` del snapshot por `(escenario, hora, K)`
    - Exponer los hooks `useViewer` y `useSnapshot`
    - Estado de avisos `basemapError` y `buildingsError`
    - _Requirements: 5.3, 7.7, 9.7, 11.1_

  - [x] 7.3 Implementar `TopBar`, `EmergencyIndicator` y `ViewSwitch`
    - Título "CotaCero Chiclayo"
    - Indicador con `levelPresentation`, `animate-pulse` solo en Nivel 3 y `motion-reduce:animate-none`
    - Conmutador como `radiogroup` con "Vista Operador COER" y "Vista Ciudadano"
    - Avisos en español para fallos del basemap y del GeoJSON
    - _Requirements: 2.3, 3.5, 5.1, 5.2, 5.4, 5.5, 5.6, 5.8, 10.7_

  - [x] 7.4 Implementar `SimulationPanel`
    - Selector de escenario, `input range` de horas (0 a 48, paso 1) con `formatHours` y `tabular-nums`, y `input range` de K (0 a 10)
    - Etiquetas en español e íconos `CloudRain`, `Clock` y `Droplets`
    - Oculto en Vista Ciudadano
    - _Requirements: 6.2, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9_

  - [x] 7.5 Implementar `ComparisonCard`
    - Barras "Antes" en `#EF4444` y "Después" en `#10B981`, con `role="progressbar"`, `aria-valuemin`, `aria-valuemax` y `aria-valuenow`
    - Diferencia con `formatDelta`, etiqueta "estimado/estimada" y `tabular-nums`
    - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.6, 9.9, 9.10, 12.1_

  - [x] 7.6 Implementar `RightPanel` y las cuatro pestañas
    - Archivos: `RightPanel.tsx` y `tabs/RoutesTab.tsx`, `PumpsTab.tsx`, `IncidentsTab.tsx`, `AlertsTab.tsx`
    - `role="tablist"`, íconos de lucide-react, pestañas filtradas por `visibleTabs`
    - Mensaje "No hay datos para el escenario seleccionado" cuando una pestaña está vacía
    - Rutas con Color_Ruta_Activa e incidentes con la etiqueta "percepción ciudadana"
    - `overflow-y-auto` y `overscroll-contain` en el contenido
    - Incluir las tres `ComparisonCard`
    - _Requirements: 6.1, 6.3, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 9.1, 12.4_

  - [ ]\* 7.7 Escribir pruebas de componentes de `TopBar` y `SimulationPanel`
    - Archivos: `TopBar.test.tsx` y `SimulationPanel.test.tsx` en `src/ui/hud/`
    - Cubrir título y conmutador, pulso solo en Nivel 3, etiquetas e íconos, rangos y operación con teclado, y propagación del cambio en el mismo ciclo de render
    - _Requirements: 5.1, 5.4, 5.5, 5.8, 7.5, 7.7, 7.8, 7.9_

  - [ ]\* 7.8 Escribir pruebas de componentes de `ComparisonCard` y `RightPanel`
    - Archivos: `ComparisonCard.test.tsx` y `RightPanel.test.tsx` en `src/ui/hud/`
    - Cubrir `role="progressbar"` con `aria-value*`, colores de barras, `tabular-nums`, pestañas con ícono y contenido exclusivo, mensaje de pestaña vacía, ausencia de `bg-white` y `bg-blue-*`
    - _Requirements: 8.2, 8.4, 8.9, 9.5, 9.6, 9.10, 10.2, 10.5_

- [x] 8. Implementar el mapa 3D
  - [x] 8.1 Implementar `MapCanvas` y `useMapLibre`
    - Archivos en `src/ui/map/`
    - Crear `maplibregl.Map` con estilo `https://tiles.openfreemap.org/styles/dark`, centro `[-79.8409, -6.7714]`, pitch 55 y bearing -15, a 100vw × 100vh
    - `ResizeObserver` que llama a `map.resize()`
    - Capturar errores del constructor y del evento `error` antes de `load`, y mostrarlos en un `FloatingPanel`
    - Reportar el fallo del estilo al `ViewerProvider` como `basemapError`
    - Ocultar las capas `fill-extrusion` del estilo base al cargar
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3_

  - [x] 8.2 Implementar `useBuildingsLayer` y el tooltip de hospital
    - En `load`, hacer `fetch` con `AbortController` de `/data/edificios-chiclayo.geojson`
    - Validar `FeatureCollection`; si falla, no añadir la capa y reportar `buildingsError`
    - Añadir la fuente `edificios` y la capa `fill-extrusion` con `heightExpr` y `colorExpr`
    - Mostrar en un `FloatingPanel` el nombre del hospital con el cursor encima, solo si tiene `name`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3_

  - [ ]\* 8.3 Escribir pruebas del mapa con `maplibre-gl` simulado
    - Archivo: `src/ui/map/MapCanvas.test.tsx`
    - Verificar opciones de creación, `resize`, camino de error de inicialización, fallos de estilo y de GeoJSON, la capa con las expresiones esperadas y el tooltip con nombre
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 2.3, 3.1, 3.4, 3.5, 4.3_

- [x] 9. Integrar la aplicación
  - [x] 9.1 Conectar todo en `App.tsx`
    - Montar `ViewerProvider` con `createSimulatedDataSource()`, `MapCanvas` a pantalla completa y los tres paneles flotantes con `PanelErrorBoundary`
    - Ajustar `src/index.css` y `src/main.tsx`: fondo oscuro, mapa a 100vw × 100vh, sin márgenes ni fondos blancos
    - Eliminar los estilos y el contenido de plantilla de Vite en `App.css` y `App.tsx`
    - _Requirements: 1.1, 5.6, 6.1, 6.2, 10.1, 10.2, 11.3, 11.4_

  - [ ]\* 9.2 Escribir una prueba de integración de `App`
    - Archivo: `src/App.test.tsx` con `maplibre-gl` simulado
    - Cubrir el estado inicial, el cambio a Vista Ciudadano (oculta el panel izquierdo y la pestaña Motobombas, conserva escenario, hora y K) y la actualización del indicador y las tarjetas al mover los controles
    - _Requirements: 5.7, 6.1, 6.2, 6.3, 6.4, 6.5, 7.7, 9.7_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Corregir la carga del worker de MapLibre
  - [x] 11.1 Configurar la URL del worker con `setWorkerUrl`
    - En `src/ui/map/useMapLibre.ts`, importar `setWorkerUrl` de `maplibre-gl` y `workerUrl` desde `maplibre-gl/dist/maplibre-gl-worker.mjs?url`
    - Llamar a `setWorkerUrl(workerUrl)` una sola vez, antes de crear el `Map`
    - Debe funcionar con `npm run dev`, `npm run build` y `npm run preview` (el worker se copia a `dist/`)
    - Añadir tipos para `?url` si `vite/client` no está incluido en `tsconfig.app.json`
    - _Requirements: 1.2, 1.5, 2.1, 2.3_

## Notes

- Las tareas marcadas con `*` son opcionales y pueden omitirse para un MVP más rápido.
- Cada tarea referencia requisitos concretos para trazabilidad.
- Las pruebas de propiedades usan fast-check, mínimo 100 iteraciones, y cada propiedad es una prueba separada en su propio archivo.
- Los criterios 2.1 y 2.2 (carga real del basemap) y 10.8 (contraste) se verifican manualmente con red, como indica el diseño.
- Este plan solo cubre la creación de código. No incluye despliegue ni pruebas con usuarios.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3", "4.1", "5.1"] },
    {
      "id": 3,
      "tasks": [
        "2.4",
        "2.5",
        "2.6",
        "2.7",
        "2.8",
        "2.9",
        "2.10",
        "3.1",
        "4.2",
        "5.2"
      ]
    },
    { "id": 4, "tasks": ["3.2", "3.3", "3.4", "4.3", "4.4", "4.5", "5.3"] },
    { "id": 5, "tasks": ["5.4", "5.5", "5.6", "5.7", "5.8", "5.9", "5.10"] },
    { "id": 6, "tasks": ["6"] },
    { "id": 7, "tasks": ["7.1", "7.2"] },
    { "id": 8, "tasks": ["7.3", "7.4", "7.5", "8.1"] },
    { "id": 9, "tasks": ["7.6", "7.7", "8.2"] },
    { "id": 10, "tasks": ["7.8", "8.3", "9.1"] },
    { "id": 11, "tasks": ["9.2"] },
    { "id": 12, "tasks": ["10"] },
    { "id": 13, "tasks": ["11.1"] }
  ]
}
```
