# Requisitos — 03 Triaje y Alertas (M4 Sensor Ciudadano en Vivo + M5 Difusión de Alertas Hiperlocales)

Rama de trabajo: `triaje-cloud`. Región AWS: `us-east-1`.

## Restricciones generales

- R0.1 No modificar `src/types/domain.ts`, `src/engine/` ni `src/App.tsx`. Las extensiones de tipos viven en `src/features/triaje/types.ts` y se construyen sobre `domain.ts` (`FloodLevel`, `IncidentReport`, `RoadEdge`, `LngLat`, `EdgeId`).
- R0.2 TypeScript sin `any`. Sin Redux ni Zustand: reactividad con React 19 + `useSyncExternalStore`.
- R0.3 Ubicación: M4 en `src/features/triaje/`, M5 en `src/features/alertas/`, backend en `amplify/`. Pruebas Vitest junto a cada módulo (`*.test.ts`).
- R0.4 Regla de producto: nunca mostrar centímetros exactos. Solo niveles operativos: Nivel 1 (Verde, normal), Nivel 2 (Ámbar, 15–30 cm estimado), Nivel 3 (Rojo, >30 cm estimado, vía bloqueada). Toda métrica se etiqueta como "estimada".
- R0.5 No ejecutar `ampx sandbox` ni crear recursos en AWS sin confirmación explícita del usuario.

## M4 — Sensor Ciudadano en Vivo

### R1 Utilidades de imagen
- R1.1 Validar que el archivo sea imagen por tipo MIME antes de procesarlo.
- R1.2 Comprimir en cliente con Canvas a un lado mayor máximo de 1024 px y JPEG calidad ~0.72.
- R1.3 Entregar Data URL (persistencia local) y Blob/Uint8Array (subida a S3), con peso antes y después.
- R1.4 Errores de lectura o decodificación se reportan con un error tipado y mensaje claro, sin excepciones sin capturar en la UI.

### R2 Emparejamiento de aristas
- R2.1 `getEdgesWithinRadius(coords, edges, radiusMeters = 25)` es una función pura con distancia Haversine a vértices y segmentos.
- R2.2 Devuelve TODAS las aristas dentro del radio (doble calzada, cuadras fragmentadas en OSM), nunca solo la más cercana.
- R2.3 Excluye aristas a más del radio.
- R2.4 Si no se pasan aristas del grafo y el reporte trae `affectedEdgeIds` manuales o precargados, devuelve esos IDs como respaldo.

### R3 Estado y persistencia local-first
- R3.1 Inicializa con 4 reportes realistas de Chiclayo (Av. Elvira García y García, Av. Bolognesi, Av. Sáenz Peña, entorno del Hospital Regional Lambayeque) con fotos placeholder SVG en Data URI.
- R3.2 Persiste en `localStorage` con clave versionada `cotacero:triaje:v1`.
- R3.3 Ante `QuotaExceededError` descarta la foto base64 más antigua, conserva los metadatos, marca `photoEvicted` y reintenta, sin lanzar excepción.
- R3.4 Acciones: `createReport`, `applyAiSuggestion`, `confirmReport(id, levelOverride?, operatorNote?)`, `discardReport(id)`, `resetDemoData`, `getPendingSortedByUrgency()` (urgencia desc, severidad desc, timestamp asc), `getBlockedEdgeIdsByReports(edges?)` (IDs únicos de todas las aristas bloqueadas por reportes CONFIRMADOS en Nivel 3).
- R3.5 Hook `useTriajeStore()` basado en `useSyncExternalStore`.

### R4 Clasificación y adaptador cloud
- R4.1 Interfaz `TriajeCloudAdapter` con `uploadPhoto`, `createRemoteReport`, `classifyPhotoWithVision`, `subscribeToReports`, `isCloudConfigured`.
- R4.2 `classifyLocally` sugiere severidad 1–3, urgencia y justificación breve según tipo de incidente y palabras clave.
- R4.3 Toda sugerencia lleva `source: 'AI_BEDROCK' | 'FALLBACK_LOCAL'` y estado `SUGERIDO`. Nunca se confirma automáticamente.
- R4.4 Detección dinámica de configuración Amplify (`amplify_outputs.json` o variable de entorno). Sin configuración, o ante error de red, CORS, timeout (8 s) o credenciales, se usa el modo local de inmediato, sin bloquear la UI ni dejar reportes huérfanos en PENDIENTE sin sugerencia.

### R5 Backend Amplify Gen 2 (sin desplegar)
- R5.1 Auth con identidad de invitado (Cognito guest) y grupo `COER` para operadores.
- R5.2 Bucket S3 de fotos: guest lee y sube en `public/reports/*`; la Lambda `clasificar-foto` lee.
- R5.3 Modelo `Report` consistente con el dominio. El rol `guest` SOLO tiene `create` y `read`, nunca `update` ni `delete`. Los campos de triaje (estado, severidades, urgencia, confianza, justificación, origen) no los puede escribir el invitado.
- R5.4 Lambda `clasificar-foto` (Node/TypeScript, timeout 30 s) disparada server-side, lee la foto con `s3:GetObject`, invoca Bedrock Converse con `us.amazon.nova-lite-v1:0` y `toolConfig` con esquema JSON estricto (`tipo`, `severidad`, `urgencia`, `confianza`, `justificacion`), sin `JSON.parse` sobre texto libre, y actualiza DynamoDB con IAM de servidor.

### R6 Vista Ciudadano
- R6.1 Estilo táctico oscuro según `ui-design.md`.
- R6.2 `<input type="file" accept="image/*">` sin `capture`. Previsualización comprimida y peso antes/después.
- R6.3 Tipos: `aniego_no_registrado`, `via_puente_bloqueado`, `poste_cable_caido`.
- R6.4 Prop `selectedCoords?: [number, number] | null`; selector de intersecciones conocidas como respaldo.
- R6.5 Vista previa de la sugerencia etiquetada "Sugerido" con insignia de origen.
- R6.6 Envía al store (y a la nube si está activa), muestra confirmación en estado PENDIENTE y limpia el formulario.

### R7 Vista Operador COER
- R7.1 Cola de PENDIENTES ordenada por urgencia con foto (o aviso si fue compactada), tipo, coordenadas, aristas estimadas, nivel sugerido, confianza, origen y justificación.
- R7.2 Ajustar severidad 1–3, nota opcional, CONFIRMAR o DESCARTAR.
- R7.3 Al confirmar, invoca `onReportsChanged(blockedEdgeIds)`.
- R7.4 Sección colapsable de procesados y botón para restaurar los 4 reportes de demo.

## M5 — Difusión de Alertas Hiperlocales

### R8 Plantillas
- R8.1 Funciones puras deterministas que generan boletines desde reportes CONFIRMADOS (calles, nivel 1–3, rutas alternas opcionales).
- R8.2 Siempre rangos estimados ("15–30 cm estimado", ">30 cm estimado"); prohibido imprimir centímetros exactos.
- R8.3 `generateExecutiveSummary` con conector opcional a Bedrock (`us.amazon.nova-lite-v1:0`) y plantilla determinista como respaldo inmediato.

### R9 Despachador
- R9.1 Vista previa del boletín, selector de canal (SMS/WhatsApp breve o Comunicado COER).
- R9.2 "Copiar alerta" con `navigator.clipboard` y respaldo `textarea` + `execCommand`.
- R9.3 "Compartir" con Web Share API y respaldo `https://wa.me/?text=...`.

## R10 Pruebas
- R10.1 `triajeStore`: 4 reportes precargados, orden por urgencia, Nivel 3 confirmado bloquea aristas, descarte, `QuotaExceededError`.
- R10.2 `edgeMatcher`: Haversine, varias aristas dentro de 25 m, exclusión fuera de 25 m.
- R10.3 `alertTemplates`: determinismo y verificación por regex de que no hay centímetros exactos.
- R10.4 `awsTriajeAdapter`: respaldo inmediato cuando AWS no está configurado o la promesa falla o expira.
