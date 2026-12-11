# Implementation Plan: 01.1-ruteo-motobombas

## Overview

Se implementa en TypeScript puro dentro de `src/engine/`. Primero el núcleo de ruteo compartido, luego M2 (ruteo seguro), M3 (optimizador voraz de motobombas) y por último la integración. Las pruebas viven en `src/engine/__tests__/`.

## Tasks

- [x] 1. Implementar el núcleo de ruteo
  - [x] 1.1 Ampliar los errores del motor
    - Añadir `UNKNOWN_NODE` e `INVALID_INPUT` a `EngineError` en `errors.ts`
    - _Requirements: 1.10, 2.1_
  - [x] 1.2 Implementar `routingCore.ts`
    - Perfiles de movilidad, penalización de Nivel 2, costo de arista, red indexada, heap determinista y búsqueda de Dijkstra multi-fuente
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.11_

- [x] 2. Implementar el ruteo seguro (M2)
  - [x] 2.1 Implementar `findSafeRoute` en `dijkstra.ts`
    - Ruta, tiempo estimado, tiempo base, retraso y destinos aislados
    - _Requirements: 1.7, 1.8, 1.9, 1.10_
  - [x] 2.2 Escribir pruebas del ruteo
    - Crear `src/engine/__tests__/dijkstra.test.ts` con bloqueo por Nivel 3, desvío por Nivel 2 por perfil, `blockedEdgeIds`, aislados y nodo inexistente
    - _Requirements: 3.3_

- [x] 3. Implementar el optimizador de motobombas (M3)
  - [x] 3.1 Implementar `deriveDemand` en `demand.ts`
    - _Requirements: 2.3_
  - [x] 3.2 Implementar `optimizePumps` en `greedyPumps.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11_
  - [x] 3.3 Escribir pruebas del optimizador
    - Crear `src/engine/__tests__/greedyPumps.test.ts` con ranking, K=0, K inválido, `blockedEdgeIds`, monotonía de K=0 a 10 y determinismo
    - _Requirements: 3.3_

- [x] 4. Checkpoint final
  - [x] 4.1 Exportar la API pública desde `src/engine/index.ts`
    - _Requirements: 3.1_
  - [x] 4.2 Ejecutar `npx vitest run`, `npm run lint` y `npx tsc -b`, y confirmar que todo pasa
    - _Requirements: 3.1, 3.2_

## Notes

- La población por nodo es una estimación (plantas × `PERSONS_PER_LEVEL`) y debe calibrarse con datos censales.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "3.1"] },
    { "id": 3, "tasks": ["2.2", "3.2"] },
    { "id": 4, "tasks": ["3.3", "4.1"] },
    { "id": 5, "tasks": ["4.2"] }
  ]
}
```
