# Diseño — 03 Triaje y Alertas

## Estructura

```
src/features/triaje/
  types.ts                 Tipos de triaje construidos sobre src/types/domain.ts
  chiclayoLocations.ts     Intersecciones conocidas (coordenadas aproximadas de demo)
  geo.ts                   Haversine y distancia punto-segmento (puro)
  edgeMatcher.ts           getEdgesWithinRadius (puro)
  imageUtils.ts            Validación y compresión con Canvas
  localClassifier.ts       classifyLocally (puro, compartido con la Lambda)
  demoData.ts              4 reportes precargados
  triajeStore.ts           Store externo + persistencia + useTriajeStore
  awsTriajeAdapter.ts      Interfaz TriajeCloudAdapter, adaptador local, orquestación con respaldo
  amplifyCloudAdapter.ts   Implementación Amplify Gen 2 (carga diferida)
  CitizenReportForm.tsx    Vista Ciudadano
  OperatorTriageQueue.tsx  Vista Operador COER
  ui.tsx                   Piezas visuales compartidas (insignias de nivel y origen)
src/features/alertas/
  alertTemplates.ts        Boletines deterministas + generateExecutiveSummary
  shareUtils.ts            Copiar y compartir con respaldos
  AlertDispatcher.tsx      UI de difusión
amplify/
  backend.ts, auth/, storage/, data/, functions/clasificar-foto/
```

## Tipos

`TriageReport extends IncidentReport`. Conserva `status: IncidentStatus` del dominio sincronizado con `triageStatus`:

| triageStatus | status (dominio) |
|---|---|
| PENDIENTE | pendiente |
| CONFIRMADO | verificado |
| DESCARTADO | descartado |

Así cualquier consumidor de `IncidentReport` (motor, mapa) sigue funcionando. `reportedLevel` toma la severidad sugerida. `finalLevel` es la severidad que fija el operador.

## Store

`createTriajeStore({ storage, now, idFactory })` devuelve un store con `subscribe`/`getSnapshot` para `useSyncExternalStore`. El estado es inmutable: cada acción crea un snapshot nuevo y notifica.

Persistencia: `{ version: 1, reports }` en `cotacero:triaje:v1`. Si `setItem` lanza un error de cuota, se elimina la foto Data URL del reporte más antiguo que aún la tenga (`photoEvicted = true`) en memoria y se reintenta hasta guardar o quedarse sin fotos. Si aun así falla, el estado sigue en memoria y `persistenceError` queda en `true`. Nunca se lanza excepción a la UI.

Si `localStorage` no existe (tests, SSR, modo privado), el store funciona solo en memoria.

## Bloqueo de aristas

`getBlockedEdgeIdsByReports(edges?)` recorre reportes `CONFIRMADO` con `finalLevel === 3`. Une los `affectedEdgeIds` del reporte con `getEdgesWithinRadius(position, edges, 25)` cuando hay grafo. Devuelve IDs únicos ordenados.

`getEdgesWithinRadius` proyecta cada segmento en un plano equirectangular local centrado en el punto (error despreciable a 25 m) para hallar el punto más cercano, y mide la distancia final con Haversine. Devuelve todas las aristas a distancia ≤ radio, ordenadas por distancia y luego por ID.

## Flujo cloud y respaldo

```
Ciudadano envía
  1. store.createReport (local, PENDIENTE, sugerencia FALLBACK_LOCAL inmediata)   <- nunca huérfano
  2. si isCloudConfigured():
       uploadPhoto -> S3 public/reports/<id>.jpg           (timeout 8 s)
       createRemoteReport -> AppSync Report.create (guest)  (timeout 8 s)
       classifyPhotoWithVision -> espera sugerencia del servidor (timeout 8 s)
       si llega AI_BEDROCK -> store.applyAiSuggestion
  3. cualquier fallo -> se conserva la sugerencia local, syncState = ERROR_SYNC
```

### Por qué la Lambda se dispara con DynamoDB Streams

El invitado solo tiene `create` y `read`, así que no puede escribir la sugerencia. La Lambda `clasificar-foto` se dispara con el stream de la tabla `Report` (solo eventos `INSERT`, filtrados en el event source mapping). Lee la foto, llama a Bedrock y escribe con `UpdateItem` usando su rol IAM. Ventajas:

- El cliente puede cerrar la pestaña; el reporte se clasifica igual.
- Si Bedrock falla o la foto no existe, la Lambda escribe la sugerencia `FALLBACK_LOCAL` con el mismo `classifyLocally`, así ningún reporte queda sin sugerencia.
- La escritura usa `ConditionExpression` para no pisar reportes ya procesados por un operador.

El nombre de la tabla se obtiene del `eventSourceARN` del stream y la política se crea en el stack de datos, para evitar una dependencia circular entre stacks.

Como la Lambda escribe directo en DynamoDB, AppSync no emite `onUpdate`. El cliente combina la suscripción `onCreate` con un sondeo de `list` cada 15 s.

### Seguridad del modelo Report

- Modelo: `allow.guest().to(['create', 'read'])`, `allow.group('COER').to(['read', 'update'])`.
- Campos de triaje (`estado`, `severidadSugerida`, `severidadFinal`, `urgencia`, `confianza`, `justificacion`, `origenSugerencia`, `tipoSugerido`, `notaOperador`): regla por campo `guest -> read`, `COER -> read, update`. El invitado no puede fijarlos al crear.
- La Lambda valida `s3Key` (solo `public/reports/`), tipo de incidente y coordenadas dentro del área de Chiclayo antes de leer la foto. Reportes inválidos quedan `DESCARTADO` con justificación.
- Bedrock: `bedrock:InvokeModel` solo sobre el perfil `us.amazon.nova-lite-v1:0` y el modelo `amazon.nova-lite-v1:0` en us-east-1, us-east-2 y us-west-2 (destinos del perfil).

### Bedrock

Converse con `toolConfig` de una sola herramienta `registrar_triaje` y `toolChoice: { tool }`. Se lee `toolUse.input` (objeto ya estructurado) y se valida campo por campo. `maxTokens: 400`, `temperature: 0`.

## M5

`buildBulletin({ reports, channel, generatedAt, alternateRoutes, areaName })` es puro: con la misma entrada devuelve el mismo texto. La hora se formatea en UTC−5 (Perú no usa horario de verano) sin `Intl`, para no depender de la configuración regional.

`generateExecutiveSummary(input, { invoke, timeoutMs })`: si no hay `invoke` o falla, expira o devuelve centímetros exactos, se usa la plantilla. En esta fase no existe endpoint de servidor para el resumen; el conector queda listo para inyectar.

## Fuera de alcance de esta spec

- Conexión con el mapa MapLibre y `App.tsx` (lo integra Integrante B con los props públicos).
- Login de operadores COER en la UI. Mientras tanto, confirmar y descartar son acciones locales.
- Despliegue (`ampx sandbox`), que requiere confirmación explícita.
