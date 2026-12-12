# Requirements Document

## Introduction

Este spec integra el motor matemático real (`src/engine/`, specs 01 y 01.1) con el visor 3D y el HUD (spec 02) y con los módulos de triaje y alertas (spec 03). Hoy el HUD muestra datos de `createSimulatedDataSource()` (unos 12 tramos de ejemplo). Al terminar este spec, el Visor muestra resultados calculados por el Motor sobre el grafo vial real de Chiclayo: 1666 tramos, grilla de 3752 celdas, 30 establecimientos de salud y 2074 edificios del `Dataset_Base`.

Alcance:

- Una `Fuente_Motor` que implementa la misma interfaz `SimulationDataSource` que la `Fuente_Simulada`, de modo que el HUD cambia lo mínimo.
- Carga asíncrona de `public/data/chiclayo-base.json` y `public/data/open-meteo-cache.json`, con estados de carga y error en español, y respaldo a la `Fuente_Simulada` si la carga falla.
- Cálculo fuera del hilo principal (Web Worker), porque la medición del diseño muestra que el optimizador de motobombas tarda entre 0,2 s y 2,4 s en escenarios con inundación.
- Capas del mapa: tramos viales coloreados por nivel, ruta de ambulancia y motobombas en Cyan, y tramos bloqueados por reportes confirmados.
- Integración con triaje: los módulos de triaje usan los tramos reales y los tramos bloqueados por reportes confirmados en Nivel 3 se tratan como bloqueados en el ruteo y en el optimizador, y se dibujan en el mapa.

Fuera de alcance:

- Los edificios 3D sintéticos (`src/data/buildings/`, `BuildingsLayer`, `useBuildingsLayer`) no se tocan. El `Dataset_Base` contiene edificios de OpenStreetMap, que quedan como opción futura.
- No hay despliegue en AWS ni uso de `ampx`.
- No se modifica el comportamiento de `src/engine/`.

Reglas de producto que aplican a todo el spec (`.kiro/steering/product.md`): nunca mostrar centímetros exactos como verdad absoluta, usar solo los niveles operativos 1 a 3 y etiquetar toda métrica como "estimada".

## Glossary

- **Visor**: Aplicación web de CotaCero Chiclayo (Mapa_3D más HUD), definida en el spec 02.
- **HUD**: Barra_Superior, Panel_Izquierdo y Panel_Derecho flotantes del spec 02.
- **Motor**: Código de `src/engine/`, TypeScript puro, expuesto por `src/engine/index.ts`.
- **Dataset_Base**: Archivo versionado `public/data/chiclayo-base.json` con grafo vial, grilla, edificios y establecimientos de salud, validado con `loadDataset`.
- **Serie_Climatica**: Serie horaria de precipitación y saturación del suelo de `public/data/open-meteo-cache.json`, validada con `parseWeatherCache`.
- **Fuente_Simulada**: Implementación existente `createSimulatedDataSource()` de `src/data/simulated/`.
- **Fuente_Motor**: Nueva implementación de `SimulationDataSource` en `src/data/engine/` que calcula cada Snapshot con el Motor.
- **Snapshot**: Objeto `SimulationSnapshot` que el HUD consume para una combinación de Escenario_Lluvia, hora y K.
- **Consulta**: Tupla (Escenario_Lluvia, hora, K, Bloqueos_Reporte) que identifica un Snapshot.
- **Escenario_Lluvia**: Uno de `pronostico-48h`, `tormenta-moderada` o `nino-costero`.
- **Escenario_Sintetico**: Escenario_Lluvia `tormenta-moderada` o `nino-costero`, cuya serie climática se genera con fórmulas deterministas.
- **Mapeo_Clima**: Función pura que convierte (Escenario_Lluvia, hora) en el `ClimateScenario` del Motor.
- **Contexto_Motor**: Datos derivados una sola vez del Dataset_Base y la Serie_Climatica: demanda, índice del grafo, Base_Operativa, nodos de hospitales y valores de referencia.
- **Red_Vial**: Lista de `RoadEdge` que el Visor dibuja y que el triaje usa; viene del Dataset_Base (Estado_Datos "motor") o de los tramos de ejemplo (Estado_Datos "respaldo").
- **Plan_Motobombas**: Resultado de `optimizePumps` con `pumpCount` igual a `MAX_PUMPS` (10) para un escenario, una hora y unos Bloqueos_Reporte.
- **Base_Operativa**: Nodo de la Red_Vial más cercano a [-79.8409, -6.7714]; origen de la ruta de ambulancia.
- **Hospital_Destino**: Establecimiento de salud de tipo `hospital` al que la ruta de ambulancia llega con el menor tiempo estimado.
- **Bloqueos_Reporte**: Identificadores de tramos bloqueados por reportes ciudadanos CONFIRMADOS en Nivel 3 (`blockedEdgeIds` del triaje).
- **Calculador**: Web Worker que ejecuta la Fuente_Motor fuera del hilo principal.
- **Alimentador**: Objeto `SnapshotFeed` que entrega al HUD el Snapshot vigente, el indicador de cálculo en curso y acepta Consultas; descarta resultados desactualizados.
- **Estado_Datos**: Uno de `cargando`, `motor` o `respaldo`.
- **Capa_Vias**: Capa de líneas del Mapa_3D con un tramo por `RoadEdge`, coloreado por nivel.
- **Capa_Ruta**: Capa de línea del Mapa_3D con la geometría de la ruta de ambulancia.
- **Capa_Motobombas**: Capa de círculos del Mapa_3D con la ubicación de cada motobomba del Snapshot.
- **Capa_Bloqueos**: Capa del Mapa_3D que resalta los Bloqueos_Reporte.
- **Leyenda**: Panel_Flotante del mapa que explica colores y símbolos de las capas.
- **Nivel_1**: FloodLevel 1, normal, Emerald (#10B981).
- **Nivel_2**: FloodLevel 2, anegamiento moderado estimado de 15 a 30 cm, Amber (#F59E0B).
- **Nivel_3**: FloodLevel 3, crítico estimado mayor a 30 cm, vía bloqueada, Crimson (#EF4444).
- **Color_Ruta_Activa**: Cyan (#06B6D4), reservado para rutas de ambulancia, motobombas activas y hospitales.

## Requirements

### Requirement 1: Carga asíncrona de datos y estados visibles

**User Story:** Como operador del COER, quiero que el Visor cargue los datos reales sin congelar la pantalla y me informe si algo falla, para saber siempre qué datos estoy usando.

#### Acceptance Criteria

1. WHEN el Visor se inicia, THE Cargador_Datos SHALL solicitar `/data/chiclayo-base.json` y `/data/open-meteo-cache.json` en paralelo.
2. WHEN ambas respuestas llegan con estado HTTP exitoso, THE Cargador_Datos SHALL validar el Dataset_Base con `loadDataset` y la Serie_Climatica con `parseWeatherCache`.
3. WHILE el Estado_Datos es "cargando", THE Barra_Superior SHALL mostrar el texto "Cargando datos del motor…" con rol `status`.
4. WHILE el Estado_Datos es "cargando", THE Visor SHALL mantener operativos el Mapa_3D y los controles del Panel_Izquierdo y SHALL presentar un Snapshot vacío, sin ruta, sin motobombas y sin boletines.
5. WHEN la validación del Dataset_Base y de la Serie_Climatica termina sin error, THE Visor SHALL pasar al Estado_Datos "motor" y SHALL usar la Fuente_Motor.
6. IF una solicitud falla, responde con estado HTTP no exitoso o no responde en 20 000 ms, THEN THE Visor SHALL pasar al Estado_Datos "respaldo", SHALL usar la Fuente_Simulada y SHALL mostrar en la Barra_Superior un aviso en español con la causa resumida en una línea.
7. IF `loadDataset` o `parseWeatherCache` devuelven un error, THEN THE Visor SHALL pasar al Estado_Datos "respaldo" y SHALL mostrar un aviso en español que incluya el campo o el motivo informado por el Motor.
8. THE Cargador_Datos SHALL devolver los fallos como valores de tipo `Result` y SHALL NOT lanzar excepciones ante respuestas inválidas.

### Requirement 2: Fuente_Motor con el contrato existente

**User Story:** Como desarrollador de la interfaz, quiero que el motor real se conecte por la misma interfaz que los datos simulados, para no reescribir el HUD.

#### Acceptance Criteria

1. THE Fuente_Motor SHALL implementar la interfaz `SimulationDataSource` de `src/data/simulated/types.ts` sin cambiar la firma `getSnapshot(scenario, hour, k)`.
2. THE Fuente_Motor SHALL residir en `src/data/engine/` sin importar React, ReactDOM ni MapLibre.
3. THE Snapshot SHALL incluir el campo `edgeLevels`, un mapa de `EdgeId` a `FloodLevel` que contiene solo los tramos en Nivel_2 o Nivel_3.
4. THE Snapshot SHALL admitir el campo opcional `ambulanceDestinationName` con el nombre del Hospital_Destino.
5. THE Fuente_Simulada SHALL poblar `edgeLevels` con los tramos de sus fixtures cuyo nivel es Nivel_2 o Nivel_3.
6. WHEN se solicita dos veces un Snapshot con el mismo Escenario_Lluvia, hora, K y Bloqueos_Reporte, THE Fuente_Motor SHALL devolver resultados estructuralmente iguales.
7. WHEN la hora o K no son enteros o están fuera de rango, THE Fuente_Motor SHALL truncarlos a entero y limitarlos a los rangos 0 a 48 y 0 a 10.
8. THE Fuente_Motor SHALL calcular cada Snapshot solo a partir del Dataset_Base, la Serie_Climatica y los parámetros de la Consulta, sin `Date.now()` ni `Math.random()`.
9. IF el Motor devuelve un error durante el cálculo, THEN THE Fuente_Motor SHALL lanzar un `Error` con un mensaje en español que incluya el tipo de error del Motor.

### Requirement 3: Mapeo de escenario y hora al clima del Motor

**User Story:** Como operador del COER, quiero que cada escenario de lluvia y cada hora produzcan una inundación coherente, para comparar el pronóstico real con tormentas hipotéticas.

#### Acceptance Criteria

1. WHERE el Escenario_Lluvia es `pronostico-48h`, THE Mapeo_Clima SHALL construir el `ClimateScenario` con las primeras `min(hora + 1, longitud)` horas de `precipitationMm` y `saturation` de la Serie_Climatica.
2. WHERE el Escenario_Lluvia es un Escenario_Sintetico, THE Mapeo_Clima SHALL construir el `ClimateScenario` con las primeras `hora + 1` horas de una serie de 49 horas definida por las fórmulas del diseño.
3. THE Mapeo_Clima SHALL fijar `drainageMmH` en 1 para los tres escenarios.
4. WHEN la hora h1 es menor o igual que la hora h2 para el mismo Escenario_Lluvia, THE Mapeo_Clima SHALL producir la serie de h1 como prefijo de la serie de h2.
5. WHEN la hora aumenta con K igual a 0 y sin Bloqueos_Reporte, THE Fuente_Motor SHALL mantener o aumentar el nivel de cada tramo.
6. WHEN la hora es 0 en un Escenario_Sintetico, THE Fuente_Motor SHALL asignar Nivel_1 a todos los tramos.
7. WHEN la hora es 48 en `tormenta-moderada`, THE Fuente_Motor SHALL asignar Nivel_2 o Nivel_3 a al menos un tramo y Nivel_3 a menos del 25 % de los tramos.
8. WHEN la hora es 48 en `nino-costero`, THE Fuente_Motor SHALL asignar Nivel_3 a al menos un tramo y Nivel_2 o Nivel_3 a una cantidad de tramos mayor o igual que la de `tormenta-moderada`.
9. THE Mapeo_Clima SHALL producir para toda hora entera entre 0 y 48 una serie que `simulateFlood` acepta sin error.

### Requirement 4: Motobombas con el optimizador del Motor

**User Story:** Como operador del COER, quiero que el ranking de motobombas salga del optimizador real, para desplegar mis K unidades donde reconectan más población estimada.

#### Acceptance Criteria

1. WHEN se solicita un Snapshot, THE Fuente_Motor SHALL obtener un Plan_Motobombas con `optimizePumps`, con `pumpCount` igual a `MAX_PUMPS`, los niveles de celda del escenario y los Bloqueos_Reporte.
2. THE Fuente_Motor SHALL formar la lista `pumps` del Snapshot con las primeras K colocaciones del Plan_Motobombas.
3. WHEN solo cambia K y el Plan_Motobombas de esa combinación ya existe, THE Fuente_Motor SHALL reutilizar el Plan_Motobombas sin invocar `optimizePumps`.
4. WHEN dos horas distintas producen los mismos niveles en las celdas con tramos y los mismos Bloqueos_Reporte, THE Fuente_Motor SHALL reutilizar el mismo Plan_Motobombas.
5. THE Fuente_Motor SHALL convertir cada colocación del Plan_Motobombas en un `PumpPlacement` con `id` igual a `pump-{rank}`, `position` en el centro de la celda, `nodeId` del nodo más cercano a ese centro, `radiusM` igual a la mitad del lado de la celda, `expectedLevelReduction` igual al nivel previo menos 1, `coveredCellIds` con la celda y `active` verdadero.
6. WHEN K es 0, THE Fuente_Motor SHALL devolver una lista `pumps` vacía.
7. WHEN el Plan_Motobombas contiene menos de K colocaciones y K es mayor que 0, THE Pestaña "Motobombas" SHALL mostrar el texto "Solo n de K motobombas aportan mejora estimada", donde n es la cantidad de colocaciones disponibles.
8. FOR ALL K entre 0 y 10, las primeras K colocaciones del Plan_Motobombas SHALL ser iguales a las colocaciones que devuelve `optimizePumps` con `pumpCount` igual a K para la misma entrada.

### Requirement 5: Indicadores Antes y Después calculados con el Motor

**User Story:** Como operador del COER, quiero ver el efecto estimado de desplegar K motobombas, calculado sobre el grafo real, para justificar la asignación de recursos escasos.

#### Acceptance Criteria

1. THE Fuente_Motor SHALL entregar tres indicadores en este orden: `poblacion-conectada`, `hospitales-accesibles` y `vias-nivel-3`.
2. THE Fuente_Motor SHALL calcular el valor "Antes" de `poblacion-conectada` como `before.estimatedConnectedPopulation` del Plan_Motobombas y el valor "Después" como ese valor más la población reconectada acumulada de las primeras K colocaciones.
3. THE Fuente_Motor SHALL usar como máximo de `poblacion-conectada` la población estimada conectada con algún centro de salud en condiciones normales, es decir, con todas las celdas en Nivel_1 y sin Bloqueos_Reporte.
4. THE Fuente_Motor SHALL calcular `hospitales-accesibles` como la cantidad de establecimientos de tipo `hospital` alcanzables desde la Base_Operativa con el perfil `ambulance`: "Antes" con los niveles del escenario, "Después" con las celdas de las primeras K colocaciones en Nivel_1, y máximo igual a la cantidad alcanzable en condiciones normales.
5. THE Fuente_Motor SHALL calcular `vias-nivel-3` como la cantidad de tramos en Nivel_3 o bloqueados por Bloqueos_Reporte: "Antes" con los niveles del escenario, "Después" con las celdas de las primeras K colocaciones en Nivel_1, y máximo igual a la cantidad total de tramos de la Red_Vial.
6. WHEN K es 0, THE Fuente_Motor SHALL devolver valores "Después" iguales a los valores "Antes" en los tres indicadores.
7. THE Fuente_Motor SHALL devolver valores enteros "Antes" y "Después" dentro del rango entre 0 y el máximo del indicador.
8. WHEN K aumenta, THE Fuente_Motor SHALL mantener o aumentar el valor "Después" de `poblacion-conectada` y de `hospitales-accesibles`, y mantener o reducir el de `vias-nivel-3`.
9. WHEN K cambia con el mismo Escenario_Lluvia, hora y Bloqueos_Reporte, THE Fuente_Motor SHALL mantener iguales los valores "Antes" y los máximos.

### Requirement 6: Ruta de ambulancia con ruteo del Motor

**User Story:** Como despachador del COER, quiero la ruta de ambulancia más rápida hacia un hospital que evite las vías bloqueadas, para enviar la unidad por un camino viable.

#### Acceptance Criteria

1. THE Fuente_Motor SHALL calcular la ruta con `findSafeRoute`, perfil `ambulance`, origen en la Base_Operativa, los niveles de celda con las primeras K colocaciones en Nivel_1 y los Bloqueos_Reporte como tramos bloqueados.
2. THE Fuente_Motor SHALL seleccionar como Hospital_Destino el establecimiento de tipo `hospital` con la ruta de menor tiempo estimado, y SHALL desempatar por menor identificador de nodo.
3. WHEN existe una ruta, THE Fuente_Motor SHALL devolver `found` verdadero, y la ruta SHALL excluir los tramos en Nivel_3 y los Bloqueos_Reporte.
4. IF ningún hospital es alcanzable, THEN THE Fuente_Motor SHALL devolver una ruta con `found` falso, `nodeIds`, `edgeIds` y `geometry` vacíos, y el hospital más cercano en línea recta como destino.
5. IF el Dataset_Base no contiene establecimientos de tipo `hospital`, THEN THE Fuente_Motor SHALL usar todos los establecimientos de salud como candidatos.
6. IF el Dataset_Base no contiene establecimientos de salud, THEN THE Fuente_Motor SHALL devolver `ambulanceRoute` igual a `null`.
7. THE Fuente_Motor SHALL asignar a `ambulanceDestinationName` el nombre del Hospital_Destino, o "Hospital sin nombre" si el establecimiento no tiene nombre.
8. THE Pestaña "Rutas" SHALL mostrar el nombre del Hospital_Destino cuando el Snapshot lo incluye.

### Requirement 7: Nivel máximo, boletines e incidentes derivados del Motor

**User Story:** Como operador del COER, quiero que el indicador de emergencia y los boletines reflejen el estado calculado, para comunicar la situación con coherencia.

#### Acceptance Criteria

1. THE Fuente_Motor SHALL calcular `maxLevel` como el nivel más alto de los tramos del escenario sin motobombas, y SHALL asignar Nivel_3 cuando existe al menos un Bloqueo_Reporte en la Red_Vial.
2. THE Fuente_Motor SHALL generar un boletín por cada nombre de vía con al menos un tramo en Nivel_2 o Nivel_3 en `edgeLevels`, con el nivel más alto de esos tramos y el identificador del primer tramo de ese nivel.
3. THE Fuente_Motor SHALL limitar la lista de boletines a 12 elementos, ordenados por nivel descendente y luego por nombre de vía.
4. THE Fuente_Motor SHALL asignar a `issuedAt` el instante de la primera hora de la Serie_Climatica más la hora seleccionada, en formato ISO 8601.
5. THE Fuente_Motor SHALL redactar cada boletín en español y con la palabra "estimado" o "estimada".
6. THE Fuente_Motor SHALL entregar `incidents` como lista vacía, porque los reportes ciudadanos pertenecen al módulo de triaje.

### Requirement 8: Respuesta del HUD durante el cálculo

**User Story:** Como operador del COER, quiero mover los controles sin que la pantalla se congele, para operar durante la emergencia.

#### Acceptance Criteria

1. WHILE el Estado_Datos es "motor", THE Calculador SHALL ejecutar la Fuente_Motor en un Web Worker.
2. WHEN el Calculador recibe los datos del Visor, THE Calculador SHALL construir el Contexto_Motor una sola vez y SHALL reutilizarlo en todas las Consultas.
3. WHILE el Alimentador espera un resultado, THE Alimentador SHALL conservar el último Snapshot como Snapshot vigente y THE Barra_Superior SHALL mostrar el texto "Calculando…".
4. THE Alimentador SHALL mantener como máximo una Consulta en curso y SHALL descartar las Consultas intermedias, conservando solo la más reciente.
5. WHEN llega el resultado de una Consulta que ya no es la más reciente, THE Alimentador SHALL descartar ese resultado.
6. IF el Web Worker no está disponible o falla al iniciarse, THEN THE Alimentador SHALL ejecutar la Fuente_Motor en el hilo principal de forma asíncrona, con el mismo código de cálculo.
7. IF la Fuente_Motor lanza un error durante el cálculo, THEN THE Alimentador SHALL pasar el Estado_Datos a "respaldo" y SHALL mostrar un aviso en español en la Barra_Superior.
8. WHEN solo cambia K y el Plan_Motobombas está en caché, THE Calculador SHALL entregar el Snapshot en un máximo de 200 ms con el Dataset_Base de Chiclayo.
9. THE Fuente_Motor SHALL conservar en caché hasta 32 Planes_Motobombas y SHALL descartar el menos usado recientemente al superar ese límite.
10. THE Fuente_Simulada SHALL conservar su respuesta síncrona en un máximo de 200 ms del spec 02.

### Requirement 9: Capas del mapa

**User Story:** Como operador del COER, quiero ver en el mapa los tramos, la ruta y las motobombas, para entender la situación sin leer tablas.

#### Acceptance Criteria

1. WHEN el Mapa_3D termina de cargar, THE Visor SHALL agregar la Capa_Vias con un tramo por cada `RoadEdge` de la Red_Vial.
2. THE Capa_Vias SHALL colorear cada tramo con Emerald para Nivel_1, Amber para Nivel_2 y Crimson para Nivel_3, según `edgeLevels` del Snapshot, y SHALL tratar como Nivel_1 los tramos ausentes de `edgeLevels`.
3. THE Capa_Vias SHALL dibujar los tramos de Nivel_2 y Nivel_3 con mayor opacidad y mayor ancho que los de Nivel_1.
4. WHEN cambia el Snapshot, THE Visor SHALL actualizar solo los tramos cuyo nivel cambió, sin recrear la fuente de datos del mapa.
5. WHEN el Snapshot incluye una ruta con `found` verdadero, THE Capa_Ruta SHALL dibujar su geometría con Color_Ruta_Activa.
6. IF el Snapshot no incluye una ruta con `found` verdadero, THEN THE Visor SHALL dejar vacía la Capa_Ruta.
7. THE Capa_Motobombas SHALL dibujar un círculo en Color_Ruta_Activa en la posición de cada motobomba del Snapshot, con su número de ranking.
8. THE Capa_Bloqueos SHALL dibujar con línea discontinua en Crimson los tramos de los Bloqueos_Reporte.
9. THE Leyenda SHALL mostrar el texto de cada nivel ("Nivel 1", "Nivel 2", "Nivel 3") junto a su color, el símbolo de ruta y motobombas en Color_Ruta_Activa y el símbolo de bloqueo por reporte confirmado.
10. THE Leyenda SHALL utilizar el estilo de Panel_Flotante.
11. THE Visor SHALL aplicar las capas de este requisito sin modificar la Capa_Edificios del spec 02.

### Requirement 10: Integración con triaje

**User Story:** Como operador del COER, quiero que un reporte ciudadano confirmado como bloqueo afecte las rutas y el despliegue de motobombas, para que el sistema use la información de campo.

#### Acceptance Criteria

1. THE Visor SHALL entregar la Red_Vial a `CitizenReportForm` y a `OperatorTriageQueue` como su lista de tramos, en lugar de los tramos de ejemplo.
2. WHEN el almacén de triaje cambia, THE Visor SHALL recalcular los Bloqueos_Reporte con `blockedEdgeIds` sobre la Red_Vial y SHALL actualizar `reportBlockedEdgeIds` del `ViewerProvider`.
3. WHEN el Visor se inicia con reportes CONFIRMADOS en Nivel_3 ya guardados, THE Visor SHALL incluir esos reportes en los Bloqueos_Reporte sin requerir una acción del operador.
4. THE Visor SHALL conservar en los Bloqueos_Reporte solo los identificadores que existen en la Red_Vial, ordenados de forma ascendente y sin duplicados.
5. WHEN los Bloqueos_Reporte cambian, THE Alimentador SHALL enviar una nueva Consulta que los incluya.
6. THE Fuente_Motor SHALL pasar los Bloqueos_Reporte como `blockedEdgeIds` a `findSafeRoute` y a `optimizePumps`.
7. WHEN se agregan tramos a los Bloqueos_Reporte, THE Fuente_Motor SHALL mantener o reducir `poblacion-conectada` y `hospitales-accesibles` en "Antes" y "Después", y SHALL mantener o aumentar `vias-nivel-3`.
8. WHEN los Bloqueos_Reporte cambian, THE Fuente_Motor SHALL mantener iguales los niveles de `edgeLevels`.
9. WHEN un reporte tiene estado PENDIENTE o DESCARTADO, THE Visor SHALL excluir sus tramos de los Bloqueos_Reporte.

### Requirement 11: Transparencia de la fuente y etiquetado de cifras

**User Story:** Como operador del COER, quiero saber siempre si veo datos del motor o simulados, y que toda cifra figure como estimada, para no tomar un valor simulado como medición.

#### Acceptance Criteria

1. WHILE el Estado_Datos es "motor", THE Barra_Superior SHALL mostrar el texto "Motor: datos estimados".
2. WHILE el Estado_Datos es "respaldo", THE Barra_Superior SHALL mostrar el texto "Datos simulados (respaldo)" y el aviso de la causa del respaldo.
3. THE Fuente_Motor SHALL omitir la profundidad de agua (`waterDepthM`) y cualquier valor en centímetros del Snapshot, de los boletines y de los textos del HUD, excepto en las descripciones fijas de Nivel_2 y Nivel_3 de `levelPresentation`.
4. THE Visor SHALL etiquetar como "estimado" o "estimada" las cifras nuevas de este spec: población, hospitales, tramos en Nivel_3, distancia y tiempo de la ruta.
5. THE Visor SHALL describir los niveles del mapa como el nivel máximo estimado alcanzado hasta la hora seleccionada, con las K motobombas desplegadas.
6. THE Visor SHALL mantener el texto de nivel junto a cada color semántico, sin depender solo del color.

### Requirement 12: Restricciones de arquitectura, alcance y verificación

**User Story:** Como desarrollador del equipo, quiero que la integración respete la arquitectura y el alcance acordados, para no romper el trabajo de otros módulos.

#### Acceptance Criteria

1. THE Fuente_Motor SHALL consumir el Motor solo mediante `src/engine/index.ts`, sin modificar archivos de `src/engine/`.
2. THE módulo `src/data/engine/` SHALL importar solo código sin React, ReactDOM ni MapLibre, según la regla de ESLint existente.
3. THE Visor SHALL compilar el código nuevo con TypeScript estricto sin el tipo `any`.
4. THE Visor SHALL mantener sin cambios los archivos de `src/data/buildings/`, `BuildingsLayer.tsx` y `useBuildingsLayer.ts`.
5. THE Visor SHALL mantener la Fuente_Simulada utilizable como respaldo y en pruebas.
6. THE suite de pruebas SHALL usar Vitest y fast-check, con al menos 100 iteraciones por propiedad.
7. THE suite de pruebas de propiedades SHALL usar un Dataset_Base pequeño y determinista generado en código, y SHALL reservar el Dataset_Base real para pruebas de integración.
8. WHEN se completa la última tarea del plan, THE proyecto SHALL pasar `npx tsc -b`, `npx tsc -p amplify`, `npm run lint`, `npx vitest run` y `npm run build` sin errores.
9. THE plan de implementación SHALL excluir el despliegue en AWS y el uso de `ampx`.
