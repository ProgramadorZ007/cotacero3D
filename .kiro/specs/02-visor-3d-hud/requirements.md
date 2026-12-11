# Requirements Document

## Introduction

Este spec define la interfaz principal de CotaCero Chiclayo: un visor 3D a pantalla completa con un HUD (Heads-Up Display) superpuesto, siguiendo el estilo "Centro de Comando Táctico GIS oscuro" de `.kiro/steering/ui-design.md` y el stack de `.kiro/steering/tech.md` (React 19, TypeScript estricto, Tailwind CSS, MapLibre GL JS, lucide-react).

El visor muestra un mapa MapLibre GL JS centrado en Chiclayo con un basemap vectorial oscuro gratuito (Carto Dark Matter servido por OpenFreeMap) y una capa `fill-extrusion` que levanta en 3D los edificios de un GeoJSON local, resaltando los hospitales en cyan. Sobre el mapa se superponen tres elementos: una barra superior HUD, un panel flotante izquierdo de control de simulación y un panel flotante derecho con pestañas y tarjetas comparativas "Antes vs. Después".

Alcance: solo la capa de presentación (`src/ui/`). El cálculo de inundación, ruteo y optimización de motobombas pertenece al motor (`src/engine/`) y a otros specs. Mientras el motor no exista, el HUD consume datos simulados (mock) que respetan los tipos de `src/types/domain.ts`. Todas las cifras mostradas son estimadas y se expresan como niveles operativos (1 a 3), sin falsa precisión en centímetros.

## Glossary

- **Visor**: Aplicación web de CotaCero Chiclayo compuesta por el Mapa_3D y el HUD.
- **Mapa_3D**: Instancia de MapLibre GL JS que ocupa el 100% de la pantalla (100vw x 100vh) y actúa como lienzo principal.
- **HUD**: Conjunto de controles flotantes superpuestos al Mapa_3D: Barra_Superior, Panel_Izquierdo y Panel_Derecho.
- **Barra_Superior**: Barra HUD en el borde superior con título, Indicador_Emergencia y Conmutador_Vista.
- **Panel_Izquierdo**: Panel flotante izquierdo de control de simulación.
- **Panel_Derecho**: Panel flotante derecho con pestañas y tarjetas.
- **Basemap**: Estilo vectorial oscuro Carto Dark Matter servido por OpenFreeMap, sin token de pago.
- **Capa_Edificios**: Capa `fill-extrusion` del Mapa_3D alimentada por el GeoJSON_Edificios.
- **GeoJSON_Edificios**: Archivo GeoJSON estático local con polígonos de edificios de Chiclayo, cada uno con una propiedad de altura en metros y una propiedad que indica si es hospital.
- **Hospital**: Edificio del GeoJSON_Edificios marcado como centro de salud.
- **Escenario_Lluvia**: Opción de simulación; uno de "Pronóstico 48h", "Tormenta Moderada" o "El Niño Costero".
- **Selector_Escenario**: Control del Panel_Izquierdo para elegir el Escenario_Lluvia.
- **Deslizador_Horas**: Control deslizante del Panel_Izquierdo que selecciona la hora de simulación en el rango de 0 a 48 horas.
- **Control_K**: Control del Panel_Izquierdo que fija la cantidad K de motobombas disponibles, con valores enteros de 0 a 10.
- **Conmutador_Vista**: Control de la Barra_Superior que alterna entre Vista_Operador y Vista_Ciudadano.
- **Vista_Operador**: Modo "Vista Operador COER" que habilita simular lluvias, asignar motobombas y validar reportes.
- **Vista_Ciudadano**: Modo "Vista Ciudadano" orientado a reportar incidentes y consultar rutas seguras.
- **Indicador_Emergencia**: Elemento de la Barra_Superior que muestra el estado de emergencia como el nivel operativo más alto (FloodLevel) del Escenario_Lluvia y hora seleccionados.
- **Pestaña**: Una de las cuatro secciones del Panel_Derecho: Rutas, Motobombas, Incidentes, Alertas.
- **Tarjeta_Comparativa**: Tarjeta del Panel_Derecho que muestra un indicador en estado "Antes" y "Después" con barras de progreso.
- **Datos_Simulados**: Conjunto de datos de ejemplo, conformes a `src/types/domain.ts`, que alimenta el HUD mientras el motor no esté integrado.
- **Nivel_1**: FloodLevel 1, Normal, color Emerald (#10B981).
- **Nivel_2**: FloodLevel 2, anegamiento moderado estimado de 15 a 30 cm, color Amber (#F59E0B).
- **Nivel_3**: FloodLevel 3, crítico estimado mayor a 30 cm, vía bloqueada, color Crimson (#EF4444).
- **Color_Ruta_Activa**: Cyan (#06B6D4), color reservado para rutas de ambulancia, motobombas activas y Hospitales resaltados.
- **Panel_Flotante**: Contenedor HUD con fondo translúcido `bg-slate-950/85`, `backdrop-blur-md`, borde `border-slate-800/80`, sombra `shadow-2xl` y esquinas `rounded-xl`.

## Requirements

### Requirement 1: Mapa 3D a pantalla completa

**User Story:** Como operador del COER, quiero un mapa 3D que ocupe toda la pantalla, para tener el contexto espacial completo de la emergencia en un solo lienzo.

#### Acceptance Criteria

1. THE Visor SHALL renderizar el Mapa_3D con un ancho de 100vw y un alto de 100vh.
2. WHEN el Visor se inicia, THE Mapa_3D SHALL centrarse en las coordenadas [-79.8409, -6.7714] con pitch 55 y bearing -15.
3. WHEN la ventana del navegador cambia de tamaño, THE Mapa_3D SHALL ajustar su lienzo al nuevo tamaño de ventana.
4. THE Mapa_3D SHALL utilizar MapLibre GL JS sin requerir tokens de acceso de pago.
5. IF el Mapa_3D no puede inicializarse, THEN THE Visor SHALL mostrar un mensaje de error en español dentro de un Panel_Flotante con la causa resumida.

### Requirement 2: Basemap vectorial oscuro

**User Story:** Como operador del COER, quiero un fondo de mapa oscuro y gratuito, para que los colores semánticos de riesgo destaquen y la interfaz funcione sin costo de licencias.

#### Acceptance Criteria

1. THE Mapa_3D SHALL cargar el Basemap Carto Dark Matter desde OpenFreeMap como estilo vectorial.
2. WHEN el Basemap termina de cargar, THE Mapa_3D SHALL mostrar calles y etiquetas del Basemap sobre un fondo oscuro.
3. IF el estilo del Basemap no puede descargarse, THEN THE Visor SHALL mostrar un aviso en español en la Barra_Superior y conservar operativos los paneles del HUD.

### Requirement 3: Edificios en 3D

**User Story:** Como operador del COER, quiero ver los edificios de Chiclayo extruidos en 3D, para reconocer el entorno urbano real al planificar rutas y despliegues.

#### Acceptance Criteria

1. WHEN el Basemap termina de cargar, THE Mapa_3D SHALL agregar la Capa_Edificios alimentada por el GeoJSON_Edificios.
2. THE Capa_Edificios SHALL extruir cada edificio hasta la altura en metros indicada en su propiedad de altura.
3. IF un edificio del GeoJSON_Edificios carece de propiedad de altura válida, THEN THE Capa_Edificios SHALL extruir ese edificio a una altura por defecto de 9 metros.
4. THE Capa_Edificios SHALL pintar los edificios que no son Hospital con un tono slate oscuro que mantenga contraste con el Basemap.
5. IF el GeoJSON_Edificios no puede cargarse, THEN THE Visor SHALL mostrar un aviso en español en la Barra_Superior y mantener visible el Basemap.

### Requirement 4: Hospitales resaltados en cyan

**User Story:** Como operador del COER, quiero que los hospitales destaquen visualmente, para localizar de inmediato los puntos críticos de atención de salud.

#### Acceptance Criteria

1. THE Capa_Edificios SHALL pintar cada Hospital con el color Cyan (#06B6D4).
2. THE Capa_Edificios SHALL pintar los edificios que no son Hospital con un color distinto de Cyan (#06B6D4).
3. WHEN el usuario pasa el cursor sobre un Hospital, THE Mapa_3D SHALL mostrar el nombre del Hospital en un Panel_Flotante, si el GeoJSON_Edificios incluye ese nombre.

### Requirement 5: Barra superior HUD

**User Story:** Como operador del COER, quiero una barra superior con título, estado de emergencia y cambio rápido de vista, para conocer la situación y cambiar de rol sin iniciar sesión.

#### Acceptance Criteria

1. THE Barra_Superior SHALL mostrar el título "CotaCero Chiclayo".
2. THE Barra_Superior SHALL mostrar el Indicador_Emergencia con el texto del nivel operativo y su color semántico: Emerald para Nivel_1, Amber para Nivel_2 y Crimson para Nivel_3.
3. WHEN el Escenario_Lluvia o el Deslizador_Horas cambian, THE Indicador_Emergencia SHALL actualizarse al nivel operativo más alto de los Datos_Simulados correspondientes en un máximo de 200 ms.
4. WHILE el Indicador_Emergencia muestra Nivel_3, THE Indicador_Emergencia SHALL mostrar una animación de pulso visible.
5. THE Barra_Superior SHALL mostrar el Conmutador_Vista con las opciones "Vista Operador COER" y "Vista Ciudadano".
6. WHEN el usuario selecciona una opción del Conmutador_Vista, THE Visor SHALL cambiar de vista sin recargar la página ni solicitar credenciales.
7. WHEN el Visor se inicia, THE Conmutador_Vista SHALL tener seleccionada la Vista_Operador.
8. THE Barra_Superior SHALL utilizar el estilo de Panel_Flotante.

### Requirement 6: Comportamiento por vista

**User Story:** Como ciudadano, quiero una vista simplificada, para consultar rutas seguras y reportar incidentes sin controles de simulación del operador.

#### Acceptance Criteria

1. WHILE la Vista_Operador está activa, THE Visor SHALL mostrar el Panel_Izquierdo y las cuatro Pestañas del Panel_Derecho.
2. WHILE la Vista_Ciudadano está activa, THE Visor SHALL ocultar el Panel_Izquierdo.
3. WHILE la Vista_Ciudadano está activa, THE Panel_Derecho SHALL mostrar las Pestañas Rutas, Incidentes y Alertas, y ocultar la Pestaña Motobombas.
4. WHEN el usuario cambia de vista, THE Visor SHALL conservar el Escenario_Lluvia, la hora y el valor de K seleccionados.
5. WHEN la Vista_Ciudadano está activa y la Pestaña activa era Motobombas, THE Panel_Derecho SHALL activar la Pestaña Rutas.

### Requirement 7: Panel izquierdo de simulación

**User Story:** Como operador del COER, quiero elegir el escenario de lluvia, la hora y la cantidad de motobombas, para simular distintas condiciones y evaluar mi capacidad de respuesta.

#### Acceptance Criteria

1. THE Panel_Izquierdo SHALL utilizar el estilo de Panel_Flotante.
2. THE Panel_Izquierdo SHALL mostrar el Selector_Escenario con las opciones "Pronóstico 48h", "Tormenta Moderada" y "El Niño Costero".
3. WHEN el Visor se inicia, THE Selector_Escenario SHALL tener seleccionado "Pronóstico 48h".
4. THE Panel_Izquierdo SHALL mostrar el Deslizador_Horas con rango entero de 0 a 48 horas y paso de 1 hora.
5. WHEN el usuario mueve el Deslizador_Horas, THE Panel_Izquierdo SHALL mostrar la hora seleccionada con formato tabular-nums, por ejemplo "+12 h".
6. THE Panel_Izquierdo SHALL mostrar el Control_K con valores enteros de 0 a 10 y valor inicial 4.
7. WHEN el usuario modifica el Selector_Escenario, el Deslizador_Horas o el Control_K, THE Visor SHALL propagar el nuevo valor al Panel_Derecho y al Indicador_Emergencia en un máximo de 200 ms.
8. THE Panel_Izquierdo SHALL mostrar cada control con una etiqueta de texto en español y un ícono de lucide-react.
9. THE Panel_Izquierdo SHALL permitir operar todos sus controles mediante teclado.

### Requirement 8: Panel derecho con pestañas

**User Story:** Como operador del COER, quiero un panel con pestañas de rutas, motobombas, incidentes y alertas, para consultar cada módulo operativo sin abandonar el mapa.

#### Acceptance Criteria

1. THE Panel_Derecho SHALL utilizar el estilo de Panel_Flotante.
2. THE Panel_Derecho SHALL mostrar las Pestañas "Rutas", "Motobombas", "Incidentes" y "Alertas", cada una con un ícono de lucide-react.
3. WHEN el Visor se inicia, THE Panel_Derecho SHALL tener activa la Pestaña "Rutas".
4. WHEN el usuario selecciona una Pestaña, THE Panel_Derecho SHALL mostrar únicamente el contenido de esa Pestaña y resaltar la Pestaña activa.
5. THE Pestaña "Rutas" SHALL mostrar, a partir de los Datos_Simulados, la ruta de ambulancia con distancia, tiempo estimado y nivel máximo estimado, usando Color_Ruta_Activa para su identificación.
6. THE Pestaña "Motobombas" SHALL mostrar, a partir de los Datos_Simulados, el ranking de ubicaciones de motobombas con un máximo de K elementos.
7. THE Pestaña "Incidentes" SHALL mostrar, a partir de los Datos_Simulados, la lista de reportes con su nivel reportado, estado y hora de reporte.
8. THE Pestaña "Alertas" SHALL mostrar, a partir de los Datos_Simulados, boletines con el nivel operativo y la vía afectada.
9. WHERE una Pestaña no tiene elementos para mostrar, THE Panel_Derecho SHALL mostrar un mensaje en español que indique que no hay datos para el escenario seleccionado.
10. THE Panel_Derecho SHALL permitir desplazamiento vertical interno cuando el contenido de la Pestaña supere la altura disponible, sin desplazar el Mapa_3D.

### Requirement 9: Tarjetas comparativas Antes vs. Después

**User Story:** Como operador del COER, quiero ver el efecto estimado de desplegar K motobombas en comparación con no desplegarlas, para justificar la asignación de recursos escasos.

#### Acceptance Criteria

1. THE Panel_Derecho SHALL mostrar Tarjetas_Comparativas (Tarjeta_Comparativa) para los indicadores: población conectada, hospitales con acceso viable y vías en Nivel_3.
2. THE Tarjeta_Comparativa SHALL mostrar el valor "Antes" y el valor "Después" con su respectiva barra de progreso.
3. THE Tarjeta_Comparativa SHALL mostrar la diferencia entre "Después" y "Antes" con signo explícito.
4. THE Tarjeta_Comparativa SHALL etiquetar cada cifra con el texto "estimado" o "estimada".
5. THE Tarjeta_Comparativa SHALL mostrar valores con formato tabular-nums.
6. THE Tarjeta_Comparativa SHALL colorear la barra "Antes" con Crimson (#EF4444) y la barra "Después" con Emerald (#10B981).
7. WHEN el Control_K, el Selector_Escenario o el Deslizador_Horas cambian, THE Tarjeta_Comparativa SHALL actualizar sus valores y barras en un máximo de 200 ms.
8. WHEN el Control_K tiene valor 0, THE Tarjeta_Comparativa SHALL mostrar valores "Después" iguales a los valores "Antes" y diferencia "+0" o "0".
9. THE Tarjeta_Comparativa SHALL expresar los porcentajes como enteros entre 0 y 100.
10. THE Tarjeta_Comparativa SHALL exponer su barra de progreso a tecnologías de asistencia con rol `progressbar` y valores mínimo, máximo y actual.

### Requirement 10: Estilo visual táctico

**User Story:** Como operador del COER, quiero una interfaz oscura de centro de comando, para leer métricas con claridad durante una emergencia.

#### Acceptance Criteria

1. THE Visor SHALL aplicar el estilo Panel_Flotante a Barra_Superior, Panel_Izquierdo y Panel_Derecho.
2. THE Visor SHALL omitir fondos blancos, tarjetas genéricas tipo blog y botones azules por defecto en todos sus elementos.
3. THE Visor SHALL representar Nivel_1, Nivel_2 y Nivel_3 con Emerald (#10B981), Amber (#F59E0B) y Crimson (#EF4444) respectivamente.
4. THE Visor SHALL reservar Cyan (#06B6D4) para rutas de ambulancia, motobombas activas y Hospitales.
5. THE Visor SHALL aplicar `tabular-nums` a todas las métricas numéricas.
6. THE Visor SHALL utilizar íconos de lucide-react para todos los íconos de interfaz.
7. THE Visor SHALL mostrar un texto de nivel ("Nivel 1", "Nivel 2" o "Nivel 3") junto a cada color semántico, para que el significado no dependa solo del color.
8. THE Visor SHALL mantener una relación de contraste de al menos 4.5:1 entre el texto y su fondo en los Paneles_Flotantes.

### Requirement 11: Datos simulados y desacople del motor

**User Story:** Como desarrollador de la interfaz, quiero que el HUD consuma datos simulados con los tipos del dominio, para avanzar en paralelo al motor matemático y reemplazar los datos luego sin reescribir la UI.

#### Acceptance Criteria

1. THE Visor SHALL obtener los datos que muestran los paneles a través de una interfaz de datos tipada con los tipos de `src/types/domain.ts`.
2. THE Datos_Simulados SHALL proveer, para cada combinación de Escenario_Lluvia y hora, un nivel operativo máximo, una ruta de ambulancia, ubicaciones de motobombas, reportes de incidentes y boletines de alerta.
3. THE Visor SHALL implementar sus componentes en `src/ui/` sin que `src/engine/` dependa de React ni del DOM.
4. THE Visor SHALL ejecutarse sin conexión a servicios de nube propios, a excepción de la descarga del Basemap.
5. WHEN se solicitan los Datos_Simulados dos veces con el mismo Escenario_Lluvia, hora y valor de K, THE Visor SHALL obtener resultados idénticos.
6. THE Visor SHALL utilizar TypeScript estricto sin el tipo `any`.

### Requirement 12: Etiquetado de cifras estimadas

**User Story:** Como operador del COER, quiero que toda cifra aparezca como estimada y en escala de niveles, para no interpretar valores simulados como mediciones exactas.

#### Acceptance Criteria

1. THE Visor SHALL etiquetar como "estimado" o "estimada" toda cifra derivada de simulación mostrada en el HUD.
2. THE Visor SHALL expresar la severidad de anegamiento mediante Nivel_1, Nivel_2 o Nivel_3.
3. THE Visor SHALL omitir la profundidad de agua en centímetros por celda en el HUD, excepto en las descripciones de rango de nivel (Nivel_2: 15 a 30 cm; Nivel_3: mayor a 30 cm).
4. THE Visor SHALL mostrar el nivel reportado de un incidente con la etiqueta "percepción ciudadana".
