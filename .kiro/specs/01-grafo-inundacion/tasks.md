# Implementation Plan: 01-grafo-inundacion

## Overview

Se implementa en TypeScript. Primero la base común y el grafo vial, luego la grilla, las depresiones y la vinculación, el parseo de Overpass, el dataset y la caché de clima, el motor de inundación y por último los scripts de descarga. Las pruebas de propiedades usan Vitest y `fast-check` con al menos 100 iteraciones y el comentario `Feature: 01-grafo-inundacion, Property N: <texto>`.

## Tasks

- [x] 1. Preparar la base del proyecto y el motor
  - [x] 1.1 Configurar dependencias, scripts y estructura
    - Agregar `fast-check` y `tsx` como `devDependencies`
    - Agregar los scripts de `package.json`: `test` (`vitest --run`), `fetch:data` (`tsx scripts/fetch-chiclayo.ts`) y `fetch:weather` (`tsx scripts/fetch-weather.ts`)
    - Crear las carpetas `src/engine/{graph,data}`, `scripts/{config,data}` y `public/data`
    - Verificar que `tsconfig` cubre `scripts/` y que `strict` está activo, sin `any`
    - _Requirements: 11.4, 11.5, 11.6_
  - [x] 1.2 Crear los tipos comunes y ampliar el dominio
    - Crear `result.ts` (`Result`, `ok`, `err`), `errors.ts` (`EngineError`) y `geo.ts` (haversine, distancia a lo largo de una polilínea, validación WGS84)
    - Agregar a `src/types/domain.ts` los campos opcionales `RoadEdge.baseSpeedKmh`, `RoadEdge.cellId` y `GridCell.depressionFactor`
    - _Requirements: 2.3, 2.5, 4.3, 5.1_
  - [x] 1.3 Agregar la regla de pureza del motor
    - Añadir en `eslint.config.js` una regla que prohíba importar `react`, `react-dom` y `maplibre-gl` dentro de `src/engine`
    - Escribir una prueba que escanea `src/engine` y falla ante imports de DOM o red, o ante `Math.random`, `Date.now`, `new Date` y `fetch`
    - _Requirements: 11.4, 11.5, 11.6, 11.7, 11.8, 11.9_

- [x] 2. Implementar el grafo vial
  - [x] 2.1 Implementar `buildRoadGraph`
    - Validar segmentos, normalizar coordenadas extremas a 7 decimales, asignar ids `n{k}` y `e{k}`
    - Calcular `lengthM`, copiar `baseSpeedKmh`, crear aristas inversas para segmentos bidireccionales
    - Registrar rechazados y devolver `EMPTY_GRAPH` si no queda ninguno válido
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9_
  - [x] 2.2 Escribir prueba de propiedad para unicidad de nodos
    - **Property 3: Un nodo por coordenada extrema distinta**
    - **Validates: Requirements 2.1, 2.2**
  - [x] 2.3 Escribir prueba de propiedad para longitud, ids y velocidad
    - **Property 4: Longitud, identificadores y velocidad de las aristas**
    - **Validates: Requirements 2.3, 2.4, 2.5**
  - [ ]* 2.4 Escribir prueba de propiedad para el sentido de las aristas
    - **Property 5: Aristas dirigidas según el sentido**
    - **Validates: Requirements 2.6, 2.7**
  - [ ]* 2.5 Escribir prueba de propiedad para tramos rechazados
    - **Property 6: Partición entre tramos aceptados y rechazados**
    - **Validates: Requirements 2.8**
  - [x] 2.6 Implementar las consultas del grafo
    - Implementar `indexGraph`, `getNode`, `getEdge`, `outgoingEdges` y `nearestNode` con desempate lexicográfico
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [ ]* 2.7 Escribir prueba de propiedad para consultas por id
    - **Property 7: Consultas por identificador**
    - **Validates: Requirements 3.1, 3.2, 3.5**
  - [ ]* 2.8 Escribir prueba de propiedad para el nodo más cercano
    - **Property 8: Nodo más cercano equivale a la búsqueda de referencia**
    - **Validates: Requirements 3.3**
  - [ ]* 2.9 Escribir pruebas de ejemplo del grafo
    - Grafo vacío devuelve `EMPTY_GRAPH` y empate de distancia en `nearestNode` elige el menor id
    - _Requirements: 2.9, 3.4_

- [x] 3. Checkpoint: grafo vial
  - Ejecutar `npm test` y confirmar que las pruebas del grafo pasan. Consultar al usuario si hay dudas.

- [x] 4. Implementar grilla, depresiones y vinculación
  - [x] 4.1 Implementar `buildGrid`, `cellIdAt` y `locateCell`
    - Celdas de 100 m con ids `r{row}c{col}` y `INVALID_BBOX` ante límites inválidos o tamaño no positivo
    - _Requirements: 4.1, 4.2, 4.6_
  - [ ]* 4.2 Escribir prueba de propiedad para la cobertura de la grilla
    - **Property 9: La grilla cubre el cuadrante con ids únicos**
    - **Validates: Requirements 4.1, 4.2**
  - [x] 4.3 Implementar `applyDepressions`
    - Factor `maxFactor × (1 − d / radiusM)` dentro del radio, máximo entre zonas, y `INVALID_ZONE` ante zonas inválidas
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - [ ]* 4.4 Escribir prueba de propiedad para el factor de depresión
    - **Property 13: Factor de depresión igual al de referencia y acotado**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
  - [ ]* 4.5 Escribir prueba de propiedad para la distancia
    - **Property 14: El factor no aumenta con la distancia**
    - **Validates: Requirements 5.5**
  - [x] 4.6 Implementar `edgeMidpoint` y `linkEdgesToCells`
    - Asignar `cellId` por punto medio, registrar `uncoveredEdgeIds` y devolver un grafo nuevo
    - _Requirements: 4.3, 4.4, 4.5_
  - [ ]* 4.7 Escribir prueba de propiedad para la vinculación
    - **Property 10: Vinculación de aristas a la celda de su punto medio**
    - **Validates: Requirements 4.3, 4.4**
  - [ ]* 4.8 Escribir prueba de propiedad para la inmutabilidad al vincular
    - **Property 11: Vincular no muta y preserva la estructura**
    - **Validates: Requirements 4.5**

- [x] 5. Implementar el parseo de Overpass
  - [x] 5.1 Implementar `data/overpass.ts`
    - `buildOverpassQuery`, `parseOverpass`, `speedFromTags`, `heightFromTags` y la lectura de `oneway` y `roundabout`
    - Clasificar vías, edificios y centros de salud, e ignorar multipolígonos
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - [ ]* 5.2 Escribir prueba de propiedad para la clasificación
    - **Property 1: Clasificación de elementos de Overpass**
    - **Validates: Requirements 1.2**
  - [ ]* 5.3 Escribir prueba de propiedad para altura y velocidad
    - **Property 2: Altura y velocidad derivadas de las etiquetas**
    - **Validates: Requirements 1.3, 1.4, 1.5, 1.6**
  - [ ]* 5.4 Escribir prueba de ejemplo de la consulta
    - Verificar que la consulta contiene el bbox y las clases de vía transitables
    - _Requirements: 1.1_

- [x] 6. Implementar dataset y caché de clima
  - [x] 6.1 Implementar `data/dataset.ts`
    - `serializeDataset` con orden fijo de claves y `loadDataset` con validación de esquema, versión y referencias de `cellId`
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - [ ]* 6.2 Escribir prueba de propiedad de ida y vuelta
    - **Property 15: Ida y vuelta del Dataset_Base**
    - **Validates: Requirements 6.2**
  - [ ]* 6.3 Escribir prueba de propiedad para datasets inválidos
    - **Property 16: Datasets inválidos devuelven error tipado**
    - **Validates: Requirements 6.3**
  - [ ]* 6.4 Escribir pruebas de ejemplo del dataset
    - `cellId` inexistente devuelve `INVALID_DATASET` y el JSON serializado contiene todos los campos obligatorios
    - _Requirements: 6.1, 6.4_
  - [x] 6.5 Implementar `data/weather.ts`
    - `weatherUrl` y `parseWeatherCache` con normalización de saturación y validación de series
    - _Requirements: 7.1, 7.4, 7.5, 7.6_
  - [ ]* 6.6 Escribir prueba de propiedad para la normalización
    - **Property 17: Normalización de la saturación**
    - **Validates: Requirements 7.4**
  - [ ]* 6.7 Escribir prueba de propiedad para cachés inválidas
    - **Property 18: Cachés de clima inválidas devuelven error**
    - **Validates: Requirements 7.5, 7.6**
  - [ ]* 6.8 Escribir prueba de ejemplo de la URL de Open-Meteo
    - Verificar las variables horarias `precipitation` y `soil_moisture_0_to_1cm` y las coordenadas del centro
    - _Requirements: 7.1_

- [x] 7. Checkpoint: capa de datos
  - Ejecutar `npm test` y confirmar que pasan las pruebas de grilla, depresiones, vinculación, Overpass, dataset y clima. Consultar al usuario si hay dudas.

- [x] 8. Implementar el motor de inundación
  - [x] 8.1 Implementar `levels.ts`
    - `depthToLevel`, `levelLabel` con la palabra "estimado" e `isBlocked`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 10.2_
  - [ ]* 8.2 Escribir prueba de propiedad y de ejemplo de niveles
    - **Property 22: Clasificación de nivel por umbrales**
    - Incluir un ejemplo que verifica que las tres etiquetas contienen "estimado"
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.5**
  - [x] 8.3 Implementar `simulateFlood` en `floodEngine.ts`
    - Validar el escenario, calcular la reserva pico horaria, aplicar `GAIN` y el factor de depresión y asignar niveles
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 9.1, 9.2, 9.3_
  - [ ]* 8.4 Escribir prueba de propiedad para profundidades no negativas
    - **Property 19: Profundidades no negativas y lluvia cero sin agua**
    - **Validates: Requirements 8.1, 8.2, 8.3**
  - [ ]* 8.5 Escribir prueba de propiedad para la monotonía
    - **Property 20: Monotonía respecto de precipitación, saturación y drenaje**
    - **Validates: Requirements 8.4, 8.5, 8.6**
  - [ ]* 8.6 Escribir prueba de propiedad para la depresión
    - **Property 21: Más depresión implica más profundidad**
    - **Validates: Requirements 8.7**
  - [ ]* 8.7 Escribir prueba de propiedad para entradas inválidas
    - **Property 12: Entradas inválidas devuelven error tipado**
    - **Validates: Requirements 4.6, 5.6, 8.8**
  - [x] 8.8 Implementar `applyFloodToGraph`
    - Copiar el nivel de la celda a cada arista, registrar aristas sin cobertura y devolver un grafo nuevo
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_
  - [ ]* 8.9 Escribir prueba de propiedad para la propagación
    - **Property 23: Nivel de arista igual al de su celda**
    - **Validates: Requirements 10.1, 10.2, 10.3**
  - [ ]* 8.10 Escribir prueba de propiedad para la inmutabilidad al propagar
    - **Property 24: Propagar niveles no muta y preserva la estructura**
    - **Validates: Requirements 10.4, 10.5**
  - [ ]* 8.11 Escribir prueba de propiedad de determinismo
    - **Property 25: Determinismo**
    - **Validates: Requirements 11.1, 11.2, 11.3**
  - [ ]* 8.12 Escribir prueba de rendimiento
    - Simular 10 000 celdas con 72 horas y verificar que tarda menos de 2 s
    - _Requirements: 11.10_

- [x] 9. Implementar los scripts de descarga e integrar
  - [x] 9.1 Implementar `scripts/fetch-chiclayo.ts` y su configuración
    - Crear `scripts/config/chiclayo.config.ts` con el Cuadrante_Estudio editable y `scripts/data/depresiones-chiclayo.json` con una lista de zonas vacía lista para completar
    - Consultar Overpass con tiempo límite de 60 s, encadenar `parseOverpass`, `buildRoadGraph`, `buildGrid`, `applyDepressions`, `linkEdgesToCells` y `serializeDataset`
    - Escribir a un archivo temporal y renombrar a `public/data/chiclayo-base.json` solo si todo tuvo éxito. Ante fallo, salir con código 1 sin tocar el archivo existente
    - _Requirements: 1.1, 1.2, 1.7, 1.8_
  - [x] 9.2 Implementar `scripts/fetch-weather.ts`
    - Consultar Open-Meteo para el centro del cuadrante, validar con `parseWeatherCache` y escribir `public/data/open-meteo-cache.json` con `fetchedAt`
    - Ante fallo, conservar la caché previa y salir con código 1
    - _Requirements: 7.1, 7.2, 7.3_
  - [x] 9.3 Escribir pruebas de integración de los scripts
    - Con `fetch` simulado y un directorio temporal: éxito escribe el archivo, fallo conserva el archivo previo y sale con código 1
    - _Requirements: 1.7, 1.8, 7.2, 7.3_
  - [x] 9.4 Exponer la API pública del motor
    - Crear `src/engine/index.ts` que exporta las funciones y tipos públicos y confirmar que `npm run build` compila sin errores
    - _Requirements: 11.4, 11.5, 11.6_

- [x] 10. Checkpoint final
  - Ejecutar `npm test`, `npm run lint` y `npm run build`, y confirmar que todo pasa. Consultar al usuario si hay dudas.

## Notes

- Las tareas marcadas con `*` son opcionales (pruebas) y pueden omitirse para un MVP más rápido.
- Antes de ejecutar `fetch:data`, verificar los límites en `scripts/config/chiclayo.config.ts` y completar `scripts/data/depresiones-chiclayo.json` con las cuencas ciegas conocidas.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "4.1", "5.1", "6.5", "8.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "4.2", "4.3", "5.2", "5.3", "5.4", "6.6", "6.7", "6.8", "8.2", "8.3"] },
    { "id": 4, "tasks": ["2.7", "2.8", "2.9", "4.4", "4.5", "4.6", "6.1", "8.4", "8.5", "8.6", "8.7", "8.8"] },
    { "id": 5, "tasks": ["3", "4.7", "4.8", "6.2", "6.3", "6.4", "8.9", "8.10", "8.11", "8.12"] },
    { "id": 6, "tasks": ["7", "9.1", "9.2", "9.4"] },
    { "id": 7, "tasks": ["9.3"] },
    { "id": 8, "tasks": ["10"] }
  ]
}
```
