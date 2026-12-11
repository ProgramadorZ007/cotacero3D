# Requirements Document

## Introduction

Esta especificación cubre los módulos M0 (datos base) y M1 (motor de inundación) de CotaCero Chiclayo.

M0 descarga la red vial, los edificios y los centros de salud del cuadrante de estudio desde Overpass API. Construye el grafo vial y una grilla de celdas de 100 m con factores de depresión calibrados para las cuencas ciegas conocidas. Vincula cada arista a una celda y guarda todo en `public/data/chiclayo-base.json`.

M1 es el motor `floodEngine.ts`. Recibe la precipitación horaria y la saturación del suelo, tomadas de una caché JSON de Open-Meteo, y calcula el nivel operativo (1, 2 o 3) de cada celda. Luego propaga ese nivel a las aristas vinculadas.

Alcance excluido: ruteo seguro, despliegue de motobombas, reportes ciudadanos y cualquier interfaz gráfica.

Supuestos:
- Todo el código de `/src/engine` es TypeScript puro, sin React, sin DOM y sin red. Los scripts de `/scripts` corren en Node y son los únicos que acceden a la red.
- Los tipos base se reutilizan de `src/types/domain.ts` y se amplían solo con campos opcionales.
- El Cuadrante_Estudio se define en un archivo de configuración editable. Sus límites se derivan de las cuatro vías de referencia (Av. Elvira García, Hospital Regional Lambayeque, Av. Bolognesi y Av. Sáenz Peña) y el usuario debe verificarlos.
- La lista de Zonas_Depresion es un archivo de datos editable que el usuario valida con conocimiento local. El motor no inventa cuencas.
- Overpass API no entrega elevación. Por eso el modelo usa el Factor_Depresion y no la elevación del terreno. `elevationM` queda en 0.
- Toda magnitud en metros o milímetros es una estimación. Solo los niveles operativos se exponen a la interfaz.

## Glossary

- **Script_Dataset**: Script Node `scripts/fetch-chiclayo.ts` que consulta Overpass API y genera el Dataset_Base.
- **Script_Clima**: Script Node `scripts/fetch-weather.ts` que consulta Open-Meteo y escribe la Cache_Clima.
- **Motor_Grafo**: Módulo de `/src/engine` que construye y consulta el grafo vial.
- **Motor_Datos**: Módulo de `/src/engine` que construye la grilla, calcula factores de depresión, vincula aristas a celdas, y serializa y valida el Dataset_Base y la Cache_Clima.
- **Motor_Inundacion**: Módulo `floodEngine.ts` de `/src/engine` que simula el anegamiento y calcula los niveles operativos.
- **Overpass_API**: Servicio público de consulta de datos de OpenStreetMap.
- **Open-Meteo**: Servicio público de pronóstico meteorológico sin token de pago.
- **Cuadrante_Estudio**: Rectángulo geográfico (oeste, sur, este, norte) definido en configuración que delimita el área de análisis.
- **Dataset_Base**: Archivo JSON `public/data/chiclayo-base.json` con metadatos, grafo vial, celdas, edificios y centros de salud.
- **Cache_Clima**: Archivo JSON `public/data/open-meteo-cache.json` con la respuesta de Open-Meteo y su fecha de descarga.
- **Grafo_Vial**: Grafo dirigido formado por `RoadNode` y `RoadEdge`.
- **Velocidad_Base**: Velocidad de circulación en km/h de un tramo sin anegamiento. Se toma de la etiqueta `maxspeed` o de una tabla por clase de vía.
- **Celda**: Cuadrado de 100 m por 100 m de la Grilla, representado por `GridCell`.
- **Grilla**: Conjunto regular de Celdas que cubre el Cuadrante_Estudio.
- **Punto_Medio_Arista**: Punto situado a la mitad de la longitud de una arista, medido a lo largo de su geometría.
- **Zona_Depresion**: Entrada de configuración con nombre, centro, radio en metros y factor de depresión máximo de una cuenca ciega conocida.
- **Factor_Depresion**: Número mayor o igual a cero asignado a una Celda que indica cuánto tiende a acumular agua. Cero significa sin depresión.
- **Precipitacion_Horaria**: Serie de valores horarios de precipitación en mm.
- **Saturacion_Suelo**: Número entre 0 y 1 que indica cuán saturado está el suelo. 0 es suelo seco y 1 es suelo saturado.
- **Escenario_Clima**: Entrada del Motor_Inundacion con la Precipitacion_Horaria, la Saturacion_Suelo y la capacidad de drenaje en mm/h.
- **Profundidad_Estimada**: Profundidad de agua en metros calculada para una Celda. Es de uso interno y nunca se muestra como valor exacto.
- **Nivel_Operativo**: Valor `FloodLevel`. Nivel 1 es normal. Nivel 2 es anegamiento moderado estimado de 15 a 30 cm. Nivel 3 es crítico, con más de 30 cm, y la vía queda bloqueada.
- **Umbral_Nivel_2**: Profundidad estimada de 0,15 m a partir de la cual una Celda pasa a Nivel 2.
- **Umbral_Nivel_3**: Profundidad estimada de 0,30 m a partir de la cual una Celda pasa a Nivel 3.
- **Tramo_Bloqueado**: `RoadEdge` con Nivel_Operativo 3.

## Requirements

### Requirement 1: Descarga de datos del cuadrante

**User Story:** Como analista del centro de comando, quiero descargar la red vial, los edificios y los centros de salud del cuadrante de estudio, para que el sistema trabaje con datos abiertos reales de Chiclayo.

#### Acceptance Criteria

1. WHEN el Script_Dataset se ejecuta, THE Script_Dataset SHALL consultar Overpass_API usando los límites del Cuadrante_Estudio leídos de la configuración.
2. WHEN Overpass_API responde con éxito, THE Script_Dataset SHALL extraer las vías transitables para vehículos, los edificios y los centros de salud del Cuadrante_Estudio.
3. WHEN un edificio tiene la etiqueta `height`, THE Script_Dataset SHALL guardar esa altura en metros.
4. WHEN un edificio no tiene la etiqueta `height` y tiene la etiqueta `building:levels`, THE Script_Dataset SHALL guardar los niveles y estimar la altura como niveles por 3 m.
5. WHEN un tramo vial tiene la etiqueta `maxspeed` con un valor interpretable, THE Script_Dataset SHALL usar ese valor como Velocidad_Base.
6. WHEN un tramo vial no tiene `maxspeed` interpretable, THE Script_Dataset SHALL asignar la Velocidad_Base según una tabla por clase de vía.
7. WHEN el Script_Dataset termina con éxito, THE Script_Dataset SHALL escribir el Dataset_Base en `public/data/chiclayo-base.json`.
8. IF Overpass_API no responde, responde con un error HTTP o devuelve un cuerpo no interpretable, THEN THE Script_Dataset SHALL terminar con código de salida distinto de cero y dejar intacto el Dataset_Base existente.

### Requirement 2: Construcción del grafo vial

**User Story:** Como analista, quiero construir un grafo vial a partir de los tramos descargados, para que todos los módulos trabajen sobre la misma red.

#### Acceptance Criteria

1. WHEN el Motor_Grafo recibe una lista de tramos válidos, THE Motor_Grafo SHALL producir un Grafo_Vial con un `RoadNode` por cada coordenada extrema distinta.
2. WHEN dos tramos comparten una coordenada extrema, THE Motor_Grafo SHALL usar un único `RoadNode` para esa coordenada.
3. THE Motor_Grafo SHALL calcular `lengthM` de cada `RoadEdge` como la suma de las distancias geodésicas entre vértices consecutivos de su geometría.
4. THE Motor_Grafo SHALL asignar a cada `RoadEdge` un identificador único dentro del Grafo_Vial.
5. THE Motor_Grafo SHALL copiar la Velocidad_Base del tramo de origen a cada `RoadEdge` que genere.
6. WHEN un tramo es bidireccional, THE Motor_Grafo SHALL crear dos `RoadEdge` dirigidos, uno por sentido.
7. WHEN un tramo es de sentido único, THE Motor_Grafo SHALL crear un único `RoadEdge` en ese sentido.
8. IF un tramo tiene menos de dos vértices o coordenadas fuera del rango WGS84, THEN THE Motor_Grafo SHALL omitir ese tramo y registrarlo en una lista de tramos rechazados con el motivo.
9. IF no queda ningún tramo válido, THEN THE Motor_Grafo SHALL devolver un error tipado que indique que el grafo está vacío.

### Requirement 3: Consulta del grafo

**User Story:** Como analista, quiero consultar el grafo por nodo y por tramo, para que el ruteo y los reportes puedan asociarse a la red.

#### Acceptance Criteria

1. WHEN se solicita un `RoadNode` por identificador existente, THE Motor_Grafo SHALL devolver ese nodo.
2. WHEN se solicitan los tramos salientes de un nodo, THE Motor_Grafo SHALL devolver todos los `RoadEdge` cuyo `from` es ese nodo.
3. WHEN se solicita el nodo más cercano a una coordenada `LngLat`, THE Motor_Grafo SHALL devolver el `RoadNode` con la menor distancia geodésica a esa coordenada.
4. IF dos nodos están a la misma distancia mínima de la coordenada solicitada, THEN THE Motor_Grafo SHALL devolver el nodo con el identificador menor en orden lexicográfico.
5. IF se solicita un identificador de nodo o de tramo inexistente, THEN THE Motor_Grafo SHALL devolver un resultado vacío sin lanzar excepción.

### Requirement 4: Grilla de 100 m y vinculación de aristas

**User Story:** Como analista, quiero una grilla de celdas de 100 m con cada arista vinculada a su celda, para que el nivel de inundación de una celda llegue a las vías que contiene.

#### Acceptance Criteria

1. WHEN el Motor_Datos recibe un Cuadrante_Estudio válido, THE Motor_Datos SHALL generar una Grilla de Celdas de 100 m por 100 m que cubra todo el cuadrante.
2. THE Motor_Datos SHALL asignar a cada Celda un identificador único derivado de su fila y su columna.
3. WHEN el Motor_Datos recibe un Grafo_Vial y una Grilla, THE Motor_Datos SHALL asignar a cada `RoadEdge` el identificador de la Celda que contiene su Punto_Medio_Arista.
4. IF el Punto_Medio_Arista de un `RoadEdge` queda fuera de la Grilla, THEN THE Motor_Datos SHALL dejar sin `cellId` a ese `RoadEdge` y registrar su identificador en una lista de aristas sin cobertura.
5. THE Motor_Datos SHALL devolver un nuevo Grafo_Vial sin modificar el recibido, conservando los identificadores, la geometría y `lengthM` de cada `RoadEdge`.
6. IF los límites del Cuadrante_Estudio son inválidos, THEN THE Motor_Datos SHALL devolver un error tipado de configuración inválida.

### Requirement 5: Calibración de depresiones

**User Story:** Como analista, quiero calibrar factores de depresión en las cuencas ciegas conocidas, para que el modelo concentre agua donde históricamente se anega.

#### Acceptance Criteria

1. WHEN el Motor_Datos recibe una Grilla y una lista de Zonas_Depresion, THE Motor_Datos SHALL asignar a cada Celda un Factor_Depresion mayor o igual a cero.
2. WHILE una Celda no está dentro del radio de ninguna Zona_Depresion, THE Motor_Datos SHALL asignarle un Factor_Depresion de cero.
3. WHILE el centro de una Celda está dentro del radio de una Zona_Depresion, THE Motor_Datos SHALL asignarle un Factor_Depresion mayor que cero y menor o igual al factor máximo de esa zona.
4. WHILE el centro de una Celda está dentro del radio de varias Zonas_Depresion, THE Motor_Datos SHALL asignarle el mayor Factor_Depresion calculado entre ellas.
5. THE Motor_Datos SHALL calcular un Factor_Depresion que no aumenta cuando la distancia del centro de la Celda al centro de la zona aumenta.
6. IF una Zona_Depresion tiene un radio menor o igual a cero o un factor máximo negativo, THEN THE Motor_Datos SHALL devolver un error tipado de zona inválida.

### Requirement 6: Serialización del Dataset_Base

**User Story:** Como desarrollador, quiero guardar y cargar todo el conjunto de datos en un único JSON, para que la aplicación funcione sin conexión.

#### Acceptance Criteria

1. THE Motor_Datos SHALL serializar el Dataset_Base con la versión del esquema, la fecha de generación, el Cuadrante_Estudio, el Grafo_Vial, las Celdas, los edificios y los centros de salud.
2. WHEN el Motor_Datos carga un JSON de Dataset_Base válido, THE Motor_Datos SHALL devolver un Dataset_Base equivalente al que se serializó.
3. IF el JSON del Dataset_Base no cumple el esquema o tiene una versión de esquema no soportada, THEN THE Motor_Datos SHALL devolver un error tipado que indique el campo o la versión inválidos.
4. IF una `RoadEdge` del Dataset_Base referencia un `cellId` que no existe en las Celdas, THEN THE Motor_Datos SHALL devolver un error tipado de referencia inválida.

### Requirement 7: Caché de clima de Open-Meteo

**User Story:** Como operador, quiero que los datos de lluvia y suelo vengan de una caché JSON, para que el motor funcione sin conexión durante la emergencia.

#### Acceptance Criteria

1. WHEN el Script_Clima se ejecuta con conexión, THE Script_Clima SHALL consultar Open-Meteo para el centro del Cuadrante_Estudio con precipitación horaria y humedad del suelo horaria.
2. WHEN Open-Meteo responde con éxito, THE Script_Clima SHALL escribir la Cache_Clima con la respuesta y la fecha de descarga.
3. IF Open-Meteo no responde o devuelve un error, THEN THE Script_Clima SHALL conservar la Cache_Clima existente y terminar con código de salida distinto de cero.
4. WHEN el Motor_Datos carga una Cache_Clima válida, THE Motor_Datos SHALL devolver una Precipitacion_Horaria y una Saturacion_Suelo normalizada al rango de 0 a 1 para cada hora.
5. IF la Cache_Clima no contiene series de precipitación o de humedad del suelo, o ambas series tienen longitudes distintas, THEN THE Motor_Datos SHALL devolver un error tipado de clima inválido.
6. IF un valor de precipitación de la Cache_Clima es negativo o no es un número, THEN THE Motor_Datos SHALL devolver un error tipado de clima inválido.

### Requirement 8: Simulación de anegamiento

**User Story:** Como operador de emergencias, quiero simular el anegamiento a partir de la lluvia horaria y la saturación del suelo, para que pueda anticipar dónde se acumulará el agua.

#### Acceptance Criteria

1. WHEN el Motor_Inundacion recibe una Grilla y un Escenario_Clima, THE Motor_Inundacion SHALL calcular la Profundidad_Estimada de cada Celda.
2. THE Motor_Inundacion SHALL calcular una Profundidad_Estimada mayor o igual a cero para toda Celda.
3. WHILE la Precipitacion_Horaria es cero en todas las horas, THE Motor_Inundacion SHALL producir una Profundidad_Estimada de cero en todas las Celdas.
4. WHEN dos Escenarios_Clima difieren solo en que en uno la precipitación de cada hora es mayor o igual, THE Motor_Inundacion SHALL producir en cada Celda una Profundidad_Estimada mayor o igual en ese escenario.
5. WHEN dos Escenarios_Clima difieren solo en que uno tiene mayor Saturacion_Suelo, THE Motor_Inundacion SHALL producir en cada Celda una Profundidad_Estimada mayor o igual en el escenario de mayor saturación.
6. WHEN dos Escenarios_Clima difieren solo en que uno tiene mayor capacidad de drenaje, THE Motor_Inundacion SHALL producir en cada Celda una Profundidad_Estimada menor o igual en el escenario de mayor drenaje.
7. WHEN una Celda tiene mayor Factor_Depresion que otra, THE Motor_Inundacion SHALL calcular para ella una Profundidad_Estimada mayor o igual bajo el mismo Escenario_Clima.
8. IF el Escenario_Clima tiene una precipitación negativa, una saturación fuera del rango de 0 a 1, una capacidad de drenaje negativa o un valor no finito, THEN THE Motor_Inundacion SHALL devolver un error tipado de escenario inválido.

### Requirement 9: Niveles operativos estimados

**User Story:** Como operador de emergencias, quiero ver niveles operativos y no centímetros exactos, para que no interprete una estimación como una medición.

#### Acceptance Criteria

1. THE Motor_Inundacion SHALL asignar Nivel 1 a una Celda cuya Profundidad_Estimada es menor que el Umbral_Nivel_2.
2. THE Motor_Inundacion SHALL asignar Nivel 2 a una Celda cuya Profundidad_Estimada es mayor o igual que el Umbral_Nivel_2 y menor que el Umbral_Nivel_3.
3. THE Motor_Inundacion SHALL asignar Nivel 3 a una Celda cuya Profundidad_Estimada es mayor o igual que el Umbral_Nivel_3.
4. THE Motor_Inundacion SHALL exponer el Nivel_Operativo de cada Celda como único resultado destinado a la interfaz.
5. THE Motor_Inundacion SHALL exponer una etiqueta de texto para cada Nivel_Operativo que incluya la palabra "estimado".

### Requirement 10: Propagación de niveles a las aristas

**User Story:** Como operador de emergencias, quiero que cada tramo vial herede el nivel de su celda, para que las vías críticas queden marcadas como bloqueadas.

#### Acceptance Criteria

1. WHEN el Motor_Inundacion recibe un Grafo_Vial vinculado y una Grilla simulada, THE Motor_Inundacion SHALL asignar a cada `RoadEdge` el Nivel_Operativo de la Celda indicada por su `cellId`.
2. WHEN un `RoadEdge` se asigna al Nivel 3, THE Motor_Inundacion SHALL marcarlo como Tramo_Bloqueado.
3. IF un `RoadEdge` no tiene `cellId`, THEN THE Motor_Inundacion SHALL asignarle Nivel 1 y registrar su identificador como sin cobertura de simulación.
4. THE Motor_Inundacion SHALL devolver un nuevo Grafo_Vial con los niveles actualizados sin modificar el recibido.
5. WHEN el Motor_Inundacion actualiza un Grafo_Vial, THE Motor_Inundacion SHALL conservar sin cambios los identificadores, la geometría, `lengthM`, la Velocidad_Base y el `cellId` de cada `RoadEdge`.

### Requirement 11: Determinismo y ejecución offline del motor

**User Story:** Como desarrollador, quiero que el motor sea determinista y funcione sin conexión, para que los resultados sean reproducibles y utilizables en campo.

#### Acceptance Criteria

1. THE Motor_Grafo SHALL producir el mismo Grafo_Vial, con los mismos identificadores, para la misma entrada.
2. THE Motor_Datos SHALL producir la misma Grilla, los mismos Factores_Depresion y las mismas vinculaciones para la misma entrada.
3. THE Motor_Inundacion SHALL producir los mismos resultados para la misma Grilla y el mismo Escenario_Clima.
4. THE Motor_Grafo SHALL ejecutarse sin importar React, el DOM ni llamadas de red.
5. THE Motor_Datos SHALL ejecutarse sin importar React, el DOM ni llamadas de red.
6. THE Motor_Inundacion SHALL ejecutarse sin importar React, el DOM ni llamadas de red.
7. THE Motor_Grafo SHALL evitar el uso de aleatoriedad y de la hora del sistema.
8. THE Motor_Datos SHALL evitar el uso de aleatoriedad y de la hora del sistema.
9. THE Motor_Inundacion SHALL evitar el uso de aleatoriedad y de la hora del sistema.
10. WHEN el Motor_Inundacion simula una Grilla de 10 000 Celdas con 72 horas de precipitación, THE Motor_Inundacion SHALL completar la simulación en menos de 2 segundos en un navegador de escritorio actual.
