# Requirements Document

## Introduction

Esta especificación cubre los módulos M2 (ruteo táctico) y M3 (optimizador voraz de motobombas) de CotaCero Chiclayo. Ambos son TypeScript puro en `src/engine/` y reutilizan los tipos de `src/types/domain.ts` y las salidas del Spec 01 (`RoadGraph`, `Grid`, `DatasetBase`, `levels.ts`).

M2 calcula la ruta de menor tiempo entre dos nodos del grafo vial según el estado de inundación de las celdas, los bloqueos externos (reportes ciudadanos de M4) y un perfil de movilidad. M3 elige en qué celdas ubicar K motobombas para reconectar la mayor población estimada con los centros de salud.

Alcance excluido: interfaz gráfica, pintado de rutas en el mapa, captura de reportes ciudadanos (M4) y conteo de personas real (la población es una estimación).

Supuestos:
- El nivel de una arista es el nivel de su celda vinculada (`RoadEdge.cellId`). Una arista sin celda vinculada se trata como Nivel 1, igual que en el Spec 01.
- No hay datos de población en el dataset. La población por nodo la entrega el llamador. Una función auxiliar la estima a partir de edificios (personas por planta, constante ajustable).
- Los grafos de OSM guardan el sentido de circulación. El perfil peatonal también respeta el sentido de las aristas en esta versión.
- Toda métrica numérica es una estimación. Los textos para la interfaz usan niveles operativos y la palabra "estimada".

## Glossary

- **Motor_Ruteo**: Módulo `dijkstra.ts`.
- **Optimizador_Motobombas**: Módulo `greedyPumps.ts`.
- **Perfil_Movilidad**: `ambulance`, `rescue_vehicle` o `pedestrian`.
- **Bloqueo_Externo**: Id de arista incluido en el `Set<string>` `blockedEdgeIds`.
- **Tiempo_Base**: Tiempo de la mejor ruta sin inundación ni bloqueos externos.
- **Nodo_Poblacional**: Nodo del grafo con una población estimada asociada.
- **Centro_Salud**: Nodo del grafo que representa un hospital, clínica o consultorio.
- **Conectado**: Nodo poblacional con al menos una ruta válida hacia algún Centro_Salud.

## Requirements

### Requirement 1: Ruteo seguro multi-perfil

**User Story:** Como coordinador de emergencias, quiero la ruta más rápida que evite vías bloqueadas, para despachar ambulancias, vehículos de rescate o personas a pie.

#### Acceptance Criteria

1. WHEN se solicita una ruta, THE Motor_Ruteo SHALL aplicar Dijkstra sobre el grafo con costo igual al tiempo de viaje de cada arista.
2. WHEN el nivel de la celda de una arista es 3, THE Motor_Ruteo SHALL tratar la arista como bloqueada (costo infinito).
3. WHEN el id de una arista está en `blockedEdgeIds`, THE Motor_Ruteo SHALL tratar la arista como bloqueada sin importar su nivel.
4. WHEN el nivel de la celda de una arista es 2, THE Motor_Ruteo SHALL multiplicar su tiempo base por 1,4 (ambulancia), 1,8 (vehículo de rescate) o 2,5 (a pie).
5. WHEN el nivel de la celda de una arista es 1 o la arista no tiene celda, THE Motor_Ruteo SHALL usar su tiempo base.
6. THE Motor_Ruteo SHALL calcular el tiempo base de una arista con su `baseSpeedKmh` (30 km/h si falta) para los perfiles vehiculares y con 5 km/h para el perfil a pie.
7. THE Motor_Ruteo SHALL devolver `found`, la secuencia de nodos y de aristas, la geometría, la distancia, el tiempo estimado en minutos, el Tiempo_Base en minutos y el retraso (tiempo estimado menos Tiempo_Base).
8. IF no existe ruta válida, THEN THE Motor_Ruteo SHALL devolver `found = false`, tiempos nulos y secuencias vacías, sin lanzar excepción.
9. WHEN se entregan Centros_Salud o Nodos_Poblacionales como destinos de interés, THE Motor_Ruteo SHALL listar los que no son alcanzables desde el origen (aislados), ordenados por id.
10. IF el origen o el destino no existe en el grafo, THEN THE Motor_Ruteo SHALL devolver el error tipado `UNKNOWN_NODE`.
11. THE Motor_Ruteo SHALL ser determinista: la misma entrada produce la misma ruta, con desempates por orden de nodos del grafo.

### Requirement 2: Optimizador voraz de motobombas

**User Story:** Como jefe de operaciones, quiero saber dónde ubicar K motobombas, para reconectar la mayor población posible con los centros de salud.

#### Acceptance Criteria

1. IF K no es un entero entre 0 y 10, THEN THE Optimizador_Motobombas SHALL devolver el error tipado `INVALID_INPUT`.
2. WHEN K es 0, THE Optimizador_Motobombas SHALL devolver cero ubicaciones y un resumen Antes igual a Después.
3. THE Optimizador_Motobombas SHALL ejecutar hasta K iteraciones. En cada una SHALL evaluar cada celda en Nivel 2 o 3, simular su drenaje a Nivel 1, recalcular la conectividad hacia los Centros_Salud y sumar la población estimada reconectada.
4. THE Optimizador_Motobombas SHALL elegir la celda con mayor población reconectada. En caso de empate SHALL preferir el mayor ahorro de tiempo estimado ponderado por población, y luego el menor id de celda.
5. THE Optimizador_Motobombas SHALL fijar cada celda elegida en Nivel 1 para las iteraciones siguientes.
6. IF ninguna celda candidata mejora la población conectada ni el tiempo, THEN THE Optimizador_Motobombas SHALL detenerse y reportar las unidades sin asignar.
7. THE Optimizador_Motobombas SHALL devolver el ranking ordenado con, por cada celda, su nivel previo, la población estimada reconectada, el ahorro de tiempo estimado, el acumulado y un texto de justificación que contenga la palabra "estimada".
8. THE Optimizador_Motobombas SHALL devolver un resumen Antes y Después con población estimada conectada, Centros_Salud alcanzables y tiempo promedio de traslado estimado, más la reducción del tiempo promedio.
9. THE Optimizador_Motobombas SHALL respetar `blockedEdgeIds`: drenar una celda no desbloquea aristas bloqueadas externamente.
10. FOR ALL K1 < K2 con la misma entrada, la población estimada conectada con K2 SHALL ser mayor o igual que con K1.
11. THE Optimizador_Motobombas SHALL ser determinista.

### Requirement 3: Pureza y pruebas

#### Acceptance Criteria

1. THE módulos nuevos SHALL residir en `src/engine/`, sin importar React, DOM, MapLibre ni módulos de red, y sin `Math.random`, `Date.now`, `new Date` ni `fetch`.
2. THE módulos nuevos SHALL usar TypeScript estricto sin `any`.
3. THE suite en `src/engine/__tests__/` SHALL cubrir bloqueo total por Nivel 3, desvío por Nivel 2, bloqueo por `blockedEdgeIds` y mejora monotónica de conectividad al aumentar K.
