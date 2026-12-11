- Eje seleccionado: Enfoque 2 — Respuesta ante emergencias (coordinar recursos, identificar necesidades y facilitar la difusión de información confiable durante inundaciones).

## 1. La Problemática Real en Chiclayo (20 pts — Comprensión y Pertinencia)

Chiclayo metropolitana (Cercado, José Leonardo Ortiz y La Victoria) se asienta sobre una planicie costera con pendientes mínimas y sin un sistema integral de drenaje pluvial. Ante lluvias intensas asociadas al Fenómeno de El Niño, el agua no escurre hacia el mar o los drenes principales, sino que queda atrapada en decenas de cuencas ciegas históricamente documentadas (como los ejes de Av. Elvira García y García, Av. Bolognesi, Av. Sáenz Peña, Paseo Las Musas, entorno del Hospital Regional Lambayeque y sectores de JLO).

Durante la emergencia activa, el Centro de Operaciones de Emergencia Regional (COER), las municipalidades y los equipos de primera respuesta enfrentan tres cuellos de botella críticos:

- 1. Despliegue reactivo y sin criterio de red de recursos escasos: Las municipalidades cuentan con un número limitado de motobombas y cisternas. Hoy se asignan según la presión de llamadas telefónicas o reportes aislados, sin calcular qué cuenca ciega —al ser drenada— evita que hospitales, postas médicas o miles de vecinos queden completamente incomunicados.

- 2. Ceguera vial para ambulancias y brigadas: Las aplicaciones comerciales de navegación (Google Maps o Waze) no modelan el anegamiento progresivo ni el nivel de tolerancia vehicular. Una ambulancia que sale del Hospital Regional puede quedar atrapada en una vía con más de 30 cm de agua, perdiendo minutos vitales.

- 3. Ruido informativo y rumores sin verificación: Durante las tormentas circulan por redes sociales audios y fotos descontextualizadas que generan pánico, mientras los bloqueos reales en calles o puentes tardan horas en consolidarse en un mapa confiable para la población.

- 4. El límite técnico que nadie resuelve bien (y tu ventaja frente al jurado): En Chiclayo no existe topografía LiDAR urbana abierta de resolución centimétrica; los modelos satelitales gratuitos (30 m por píxel) tienen márgenes de error mayores a la profundidad de las cuencas ciegas. Prometer "centímetros exactos" de agua es falsa precisión. Lo que el operador necesita durante la emergencia es traducir la lluvia en niveles operativos de transitabilidad para decidir dónde actuar primero.

## 2. La Solución: Un Solo Grafo Operativo en Tiempo Real

CotaCero Chiclayo unifica la simulación hídrica, el reporte ciudadano y el despacho municipal sobre una misma estructura matemática: el grafo vial de la ciudad. En una sola pantalla con visualización 3D real de los edificios y calles de Chiclayo, tanto una celda inundada como un incidente reportado por un vecino se traducen en aristas penalizadas o bloqueadas, recalculando al instante las rutas de emergencia y la ubicación óptima de motobombas.

## Módulos del Sistema (Todos alineados al Enfoque 2)


| Módulo | Función durante la | Cómo funciona técnicamente |
| --- | --- | --- |
|   | emergencia |   |
| M0. Base | Reconstruye en 3D un sector | Extrae calles, intersecciones, edificios (con altura) y centros de salud desde |
| Geoespacial | crítico de Chiclayo (ej. eje Elvira | OpenStreetMap. Superpone una grilla de 100×100 m calibrada con los polígonos |
| Calibrada | García – Hospital Regional – | históricos de cuencas ciegas (INDECI/CENEPRED), pre-vinculando cada calle con su |
|   | Bolognesi – Sáenz Peña). | celda y guardándolo como JSON estático local. |
|   |   | Consume precipitación horaria y humedad de suelo de Open-Meteo (más selector de |
| M1. Mapa | Muestra qué vías colapsan bajo | escenarios: Pronóstico 48h, Tormenta Moderada, El Niño Costero). Un modelo |
| Situacional de | el pronóstico real o escenarios | determinista clasifica cada celda en Nivel 1 Verde (normal), Nivel 2 Ámbar |
| Anegamiento | de lluvia. | (anegamiento moderado estimado 15–30 cm, penaliza velocidad) o Nivel 3 Rojo |
|   |   | (crítico >30 cm, corta la calle). |
|   | Guía ambulancias, cuadrillas y | Ejecuta Dijkstra en el navegador sobre el grafo vial con perfiles de riesgo |
| M2. Ruteo Táctico | evacuados evitando zonas | (Ambulancia, Vehículo de rescate, A pie). Bloquea aristas en Nivel 3, calcula el tiempo |
| de Emergencia | aisladas. | estimado frente al escenario normal y lista qué centros de salud o manzanas están en |
|   |   | riesgo de aislamiento. |
| M3. Optimizador | Decide dónde desplegar K | Un algoritmo voraz (Greedy) evalúa iterativamente qué cuenca ciega inundada |
| Voraz de | motobombas disponibles para | drenar para reconectar la mayor cantidad de población y hospitales. Entrega el ranking |
| Motobombas | maximizar el impacto. | de despliegue y un panel visual de Antes vs. Después en el mapa 3D. |
| M4. Sensor | Integra bloqueos imprevistos | El ciudadano sube una foto y marca el punto. Amazon Bedrock (Visión) —con |
| Ciudadano en | durante la emergencia (aniegos | respaldo manual— sugiere severidad (1–3) y urgencia. Cuando el operador confirma el |
| Vivo | no modelados, caída de postes, | reporte, el incidente cierra la arista en el grafo y dispara el recálculo automático de |
|   | puentes obstruidos). | rutas y prioridades. |
| M5. Difusión de |   | Genera boletines hiperlocales instantáneos mediante plantillas validadas con rangos |
| Alertas | Emite avisos claros y verificados | estimados ("Riesgo crítico de anegamiento estimado >30 cm en [Calle]; paso |
| Accionables | para ciudadanos y operadores. | cerrado, desvío activo por [Calle alterna]"), complementado con un resumen ejecutivo |
|   |   | opcional generado por Bedrock. |

## 3. Arquitectura Técnica y Uso de AWS (25 pts Funcionalidad + 15 pts Calidad Técnica)

La arquitectura está diseñada para que nada falle en los 4 minutos de demostración en vivo y se construya sin fricción en 48 horas:


- Motor 100% en TypeScript dentro del navegador (src/engine/): El grafo vial, la actualización de niveles de inundación, Dijkstra y el optimizador voraz corren en el cliente. Un sector de Chiclayo tiene entre 2,000 y 4,000 aristas, por lo que los cálculos toman milisegundos, no requieren servidor backend de cómputo y funcionan 100% offline si falla el internet del auditorio.

- Visualización 3D ligera (src/ui/): React + TypeScript + Tailwind + MapLibre GL JS con tiles vectoriales gratuitos (OpenFreeMap) y capa fill-extrusion para levantar en 3D los edificios reales de Chiclayo sin depender de licencias pagas ni motores pesados.

- Servicios Cloud (AWS Amplify Gen 2):

- Amplify Hosting: Despliegue público continuo desde GitHub.

- Amplify Data (DynamoDB / AppSync) + Storage (S3): Persistencia en tiempo real de reportes ciudadanos y fotografías.

- Lambda + Amazon Bedrock: Clasificación asistida de las fotos de incidentes y redacción de síntesis ejecutiva.

- Selector rápido de rol en interfaz: En lugar de perder tiempo valioso de exposición iniciando y cerrando sesión en Cognito, la interfaz incluye un conmutador directo entre Vista Ciudadano (reportar incidente y ver rutas seguras) y Vista Operador COER (simular lluvias, asignar motobombas y validar reportes).

## 4. Estrategia Kiro-First (15 pts — Uso de Kiro)

Para obtener el máximo puntaje en el uso obligatorio de Kiro, el repositorio evidenciará un flujo de desarrollo estructurado desde el minuto uno:

```
/.kiro/
├── steering/
│ ├── product.md # Reglas de negocio: Enfoque 2, escala relativa 1–3, etiquetar cifras como "estimadas"
│ ├── tech.md # Convenciones TypeScript estricto, motor desacoplado de la UI, offline-first
│ └── structure.md # Arquitectura de carpetas y contratos de datos GeoJSON/Grafo
├── specs/
│ ├── 01-grafo-inundacion/ # Requisitos, diseño y tareas de M0 y M1
│ ├── 02-ruteo-motobombas/ # Requisitos, diseño y tareas de M2 (Dijkstra) y M3 (Voraz)
│ └── 03-triaje-alertas/ # Requisitos, diseño y tareas de M4 y M5
└── hooks/
└── test-engine-on-save.json # Ejecuta pruebas unitarias de Dijkstra y Voraz al guardar en /src/engine/
```

- Nota reglamentaria clave: Todo el código debe generarse exclusivamente dentro de las 48 horas oficiales usando Kiro como único asistente de programación. Hoy solo debes verificar que tu cuenta de AWS tenga activos los permisos de Amplify y acceso a los modelos de Bedrock en tu región.


## 5. Plan de Ejecución en 48 Horas (3 Integrantes)

- Integrante A (Motor Matemático — src/engine/): Construye M0 (script de descarga OSM y cruce con grilla de cuencas ciegas), M1 (modelo de acumulación), M2 (Dijkstra multi-perfil) y M3 (optimizador voraz de motobombas) con cobertura de pruebas unitarias.

- Integrante B (Mapa 3D e Interfaz — src/ui/): Implementa MapLibre con edificios 3D extruidos, capas de color de inundación, dibujo de rutas, panel de control de escenarios y comparativa Antes/Después trabajando desde la hora 4 contra un JSON simulado.

- Integrante C (Nube, Sensor Ciudadano y Demo — amplify/ + M4/M5): Configura Amplify Gen 2, el flujo de subida de foto con Bedrock Vision (y respaldo manual), el generador de alertas por plantillas y prepara los datos cacheados y el guion de pitch.

## 6. Guion de Exposición y Demo (10 Minutos Exactos)

- 1. Min 0:00 – 2:00 (Problema real): Mostrar el mapa de cuencas ciegas de Chiclayo y explicar por qué los pronósticos actuales no dicen qué ambulancia quedará bloqueada ni dónde poner las pocas motobombas disponibles.

- 2. Min 2:00 – 6:30 (Demostración práctica en vivo):

- Activar el escenario El Niño Costero en el mapa 3D: las cuencas ciegas pasan a Nivel 3 (rojo) y el Hospital Regional queda con accesos comprometidos.

- Trazar una ruta de ambulancia: Dijkstra encuentra el desvío seguro y muestra el tiempo adicional estimado.

- Asignar 4 motobombas en el optimizador voraz: el sistema señala las 4 esquinas críticas, drena esas celdas y muestra cómo sube el porcentaje de población y hospitales reconectados.

- Desde el celular (Vista Ciudadano), subir una foto de un bloqueo imprevisto: el operador lo valida en pantalla, la calle se cierra en rojo y la ruta de la ambulancia se recalcula al instante.

- 3. Min 6:30 – 8:30 (Arquitectura y Kiro): Explicar por qué el motor corre en TypeScript cliente (tolerancia offline y sin falsa precisión de centímetros) y mostrar en vivo .kiro/specs y el hook de pruebas automáticas.

- 4. Min 8:30 – 10:00 (Impacto y cierre): Presentar las alertas accionables listas para difusión y el valor inmediato de la herramienta para el COER Lambayeque.
