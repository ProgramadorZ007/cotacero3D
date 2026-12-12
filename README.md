# CotaCero 3D · Chiclayo

Visor táctico de respuesta ante inundaciones por El Niño en Chiclayo. Une sobre un mismo grafo vial la simulación de anegamiento, el ruteo seguro, el despliegue de motobombas y los reportes ciudadanos.

Todas las métricas son **estimadas**. La interfaz no muestra centímetros exactos, solo niveles operativos:

| Nivel | Color | Significado |
| --- | --- | --- |
| Nivel 1 | Verde `#10B981` | Normal |
| Nivel 2 | Ámbar `#F59E0B` | Anegamiento moderado, 15–30 cm estimado |
| Nivel 3 | Rojo `#EF4444` | Crítico, mayor a 30 cm estimado, vía bloqueada |

Las rutas de ambulancia y las motobombas activas se dibujan en cian `#06B6D4`.

## Requisitos y comandos

Node 22 o superior (probado con Node 26.15). En Windows PowerShell usa `npm.cmd` y `npx.cmd` si la política de ejecución bloquea `npm.ps1`.

```powershell
npm.cmd ci                       # instalar dependencias
npm.cmd run dev                  # visor en http://localhost:5173
npx.cmd tsc -b                   # tipos de la app
npx.cmd tsc -p amplify --noEmit  # tipos del backend Amplify
npm.cmd test                     # Vitest
npm.cmd run lint                 # ESLint
npm.cmd run build                # build de producción en dist/
npm.cmd run fetch:data           # regenera public/data/chiclayo-base.json desde Overpass (OSM)
npm.cmd run fetch:weather        # regenera public/data/open-meteo-cache.json
```

## Qué hace

**Vista Operador COER**
- Línea de tiempo inferior: escenario (El Niño Costero, Tormenta moderada, Pronóstico 48 h), Play/Pausa, hora `+0 h`…`+48 h` y lluvia en mm/h estimada. Arranca en El Niño Costero a +40 h, con vías en Nivel 2 y Nivel 3.
- Pestaña **Motobombas**: número de bombas K, indicadores Antes/Después con delta (hospitales accesibles, personas estimadas afectadas), conmutador "Sin bombas / Con bombas" y ranking de ubicaciones.
- Pestaña **Rutas**: origen y destino por hito o "Elegir en el mapa", perfiles Ambulancia, Rescate y A pie. Muestra distancia, tiempo, tiempo adicional estimado, tramos en Nivel 2 cruzados, tramos en Nivel 3 evitados y aviso de aislamiento. En el mapa, la ruta directa va en rojo discontinuo y la ruta segura en cian, con marcadores A y B.
- Pestaña **Triaje**: cola de reportes ciudadanos con foto, clasificación (IA Bedrock o respaldo local), nivel 1–3, Confirmar o Descartar. Un reporte confirmado en Nivel 3 bloquea las vías a menos de 25 m, también tras recargar.
- Pestaña **Alertas**: boletín breve o comunicado, Copiar y Compartir por WhatsApp.

**Vista Ciudadano**
- **Mapa y alertas**: zonas a evitar, boletines y buscador de ruta segura (A pie o Vehículo).
- **Reportar aniego**: formulario con foto, ubicación por pin en el mapa o cruce conocido.

En pantallas menores de 768 px el panel pasa a una hoja inferior.

## Datos reales y datos estimados

Reales (OpenStreetMap y Open-Meteo):
- Red vial: 1341 nodos y 1666 tramos de un recorte del centro de Chiclayo.
- 2074 huellas de edificios OSM, extruidas en 3D. La altura sale de las etiquetas OSM o de un valor por defecto, no de un levantamiento.
- 30 establecimientos de salud.
- 48 h de precipitación y humedad del suelo en caché.

Estimados o de referencia:
- **No hay modelo digital de elevación (DEM)**: la elevación es 0 m en todo el dataset. Las depresiones se modelan con **5 zonas críticas de referencia (sin DEM)**, ubicadas según zonas de aniego conocidas, no medidas.
- El nivel de cada vía sale de un balance hídrico simplificado sobre una grilla de 100 m. Es una estimación operativa, no una medición.
- Población afectada y tiempos de ruta son estimados.
- Algunos hospitales quedan fuera del recorte del grafo y no tienen acceso ni con vías secas. Esos no se cuentan como aislados por la inundación.

## Arquitectura

```
src/types/domain.ts      tipos del dominio
src/engine/              motor puro (sin React, DOM ni red), determinista y offline
  graph/                 grafo vial
  data/                  dataset, grilla, zonas críticas, clima
  floodEngine.ts         M1 balance hídrico
  dijkstra.ts, routingCore.ts   M2 ruteo multi-perfil
  greedyPumps.ts         M3 ubicación voraz de motobombas
src/data/engine/         integración: snapshot, Web Worker, indicadores, ruta táctica
src/features/triaje/     M4 sensor ciudadano y cola COER (local-first)
src/features/alertas/    M5 boletines
src/ui/                  visor React + MapLibre GL
amplify/                 backend Amplify Gen 2 (no desplegado)
scripts/                 descarga de OSM y clima
```

El motor corre en un Web Worker. `src/engine/purity.test.ts` falla si el motor importa React, DOM, red o SDKs.

## Sin conexión

- El dataset y el clima se sirven desde `public/data/`, sin llamadas externas.
- El mapa base intenta cargar el estilo de OpenFreeMap con un límite de 6 s. Si falla, usa un estilo local en memoria (fondo `#0b1220`, grilla, perímetro, red vial y rótulos HTML de los hitos), así el visor sigue funcionando sin internet.
- Triaje y alertas guardan su estado en `localStorage`.

## AWS

El directorio `amplify/` define auth, datos, almacenamiento y la Lambda `clasificar-foto`, que usa el modelo `us.amazon.nova-lite-v1:0` de Amazon Bedrock (Converse con `toolChoice` forzado).

- Sandbox: `npx.cmd ampx sandbox --once` (us-east-1). Genera `amplify_outputs.json`, que no se versiona.
- Sin `amplify_outputs.json`, el triaje usa el clasificador local de respaldo.
- Flujo verificado E2E como invitado: foto a S3 → `createReport` → stream de DynamoDB → Lambda → Nova Lite → sugerencia en DynamoDB (`origenSugerencia = AI_BEDROCK`).
- El invitado no puede `updateReport`, `deleteReport`, fijar campos de triaje al crear, borrar fotos ni subir fuera de `public/reports/` (AppSync devuelve `Unauthorized`, S3 `AccessDenied`).
- La sugerencia llega al cliente por sondeo (`get`/`list`): la Lambda escribe directo en DynamoDB y AppSync no emite `onUpdateReport` para esas escrituras.
- El resumen ejecutivo de Alertas es una plantilla determinista (sin IA).
- Hosting: `amplify.yml` despliega el backend de la rama con `ampx pipeline-deploy` y construye `dist/`.
