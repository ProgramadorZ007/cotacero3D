# Documento de Diseño: Visor 3D con HUD (02-visor-3d-hud)

## Overview

Este diseño describe la capa de presentación de CotaCero Chiclayo: un mapa MapLibre GL JS a pantalla completa con edificios extruidos en 3D y un HUD de tres paneles flotantes (barra superior, panel izquierdo de simulación y panel derecho con pestañas y tarjetas "Antes vs. Después").

Decisiones principales:

1. **Separación estricta en tres capas.** `src/types/domain.ts` (tipos), `src/data/` y `src/engine/` (TypeScript puro, sin React ni DOM) y `src/ui/` (React + MapLibre). La UI solo habla con una interfaz `SimulationDataSource`. Hoy la implementa un proveedor simulado; después, el motor real.
2. **Un único estado de simulación** (`escenario`, `hora`, `K`, `vista`, `pestaña`) en un reducer puro. Todos los paneles se derivan de ese estado, lo que cumple los 200 ms de propagación (Req. 5.3, 7.7, 9.7) al no haber trabajo asíncrono: los datos simulados se calculan síncronamente y de forma determinista.
3. **Lógica de presentación como funciones puras** (formato de horas, deltas, porcentajes, etiquetas "estimada", visibilidad de pestañas, color y altura de edificios). Estas funciones son el objetivo de las pruebas de propiedades. Los componentes React quedan finos.
4. **El GeoJSON de edificios no existe todavía**, así que se genera de forma sintética y determinista con un script (ver "Generación del GeoJSON de edificios"). El visor lo consume como archivo estático, igual que consumiría un GeoJSON real.
5. **Sin tokens de pago.** El basemap es Carto Dark Matter servido por OpenFreeMap (`https://tiles.openfreemap.org/styles/dark`). Es la única dependencia de red (Req. 11.4).

### Hallazgos de investigación que informan el diseño

- OpenFreeMap publica estilos vectoriales sin clave de API ni registro. Su estilo `dark` está disponible en `https://tiles.openfreemap.org/styles/dark` y sus tiles incluyen la capa `building` con `render_height`. Fuente: [OpenFreeMap](https://openfreemap.org/quick_start/). *(Contenido parafraseado; verificar la URL al implementar.)*
- Las capas `fill-extrusion` de MapLibre aceptan `fill-extrusion-height` y `fill-extrusion-color` como expresiones de estilo (`case`, `to-number`, `get`, `has`), por lo que la altura por defecto de 9 m y el color cyan de hospitales se resuelven en el estilo sin código imperativo. Fuente: [MapLibre Style Spec, fill-extrusion](https://maplibre.org/maplibre-style-spec/layers/#fill-extrusion).
- El pitch máximo por defecto de MapLibre es 60, de modo que pitch 55 es válido sin configuración extra.
- El basemap trae sus propios edificios 3D; para que solo se vean los de `GeoJSON_Edificios` (y evitar z-fighting), la capa `building` del estilo se oculta o se omite al cargar el estilo (`map.setLayoutProperty(id, 'visibility', 'none')` para capas de tipo `fill-extrusion` del estilo base).

## Architecture

```mermaid
flowchart TD
    subgraph types[src/types]
        D[domain.ts]
    end
    subgraph pure[TypeScript puro sin DOM]
        SIM[src/data/simulated/ SimulatedDataSource]
        GEN[src/data/buildings/ generateBuildings]
        FMT[src/ui/lib/ funciones puras de formato y estado]
        RED[reducer de estado del visor]
    end
    subgraph ui[src/ui React]
        APP[App / ViewerProvider]
        MAP[MapCanvas MapLibre]
        TOP[TopBar]
        LEFT[SimulationPanel]
        RIGHT[RightPanel + Tabs + ComparisonCard]
    end
    SCRIPT[scripts/generate-buildings.ts] --> GEN
    SCRIPT --> GJ[(public/data/edificios-chiclayo.geojson)]
    GJ -->|fetch| MAP
    OFM[(OpenFreeMap dark style)] -->|red| MAP
    D --> SIM
    D --> FMT
    SIM -->|SimulationSnapshot| APP
    RED --> APP
    FMT --> TOP & LEFT & RIGHT & MAP
    APP --> MAP & TOP & LEFT & RIGHT
```

### Flujo de datos

```mermaid
sequenceDiagram
    participant U as Usuario
    participant L as SimulationPanel
    participant R as reducer
    participant S as SimulationDataSource
    participant H as TopBar / RightPanel
    U->>L: mueve deslizador de horas
    L->>R: dispatch(setHour(12))
    R-->>H: nuevo ViewerState
    H->>S: getSnapshot(escenario, hora, K)
    S-->>H: SimulationSnapshot (síncrono, determinista)
    H-->>U: indicador, pestañas y tarjetas actualizados
```

`getSnapshot` se memoiza por `(escenario, hora, K)` con `useMemo`. Al ser síncrono, la actualización ocurre en el mismo ciclo de render.

### Estructura de carpetas

```
src/
  types/domain.ts                 (existente)
  data/
    buildings/generateBuildings.ts   generador sintético (puro)
    buildings/buildingSpecs.ts       hospitales y parámetros de la malla
    simulated/simulatedDataSource.ts proveedor de Datos_Simulados (puro)
    simulated/fixtures.ts            nodos, tramos y bulletins de ejemplo
    prng.ts                          mulberry32 con semilla
  engine/                         (reservado; sin dependencias de React ni DOM)
  ui/
    state/viewerState.ts             tipos + reducer puro
    lib/format.ts                    formatHours, formatDelta, toPercent, estimated...
    lib/levels.ts                    presentación por FloodLevel
    lib/buildingStyle.ts             normalizeBuildingHeight, buildingColor, expresiones
    map/MapCanvas.tsx, useMapLibre.ts
    hud/TopBar.tsx, SimulationPanel.tsx, RightPanel.tsx,
        tabs/*.tsx, ComparisonCard.tsx, FloatingPanel.tsx
scripts/generate-buildings.ts
public/data/edificios-chiclayo.geojson   (generado)
```

La regla de dependencias es: `ui → data/engine → types`. Nunca al revés. Se refuerza con una regla ESLint `no-restricted-imports` que prohíbe importar `react`, `react-dom` y `maplibre-gl` desde `src/data/` y `src/engine/`.

## Components and Interfaces

### Interfaz de datos (Req. 11.1, 11.2, 11.5)

```ts
import type {
  FloodLevel, RouteResult, PumpPlacement, IncidentReport, EdgeId,
} from '../types/domain';

export type ScenarioId = 'pronostico-48h' | 'tormenta-moderada' | 'nino-costero';
export type ViewMode = 'operador' | 'ciudadano';
export type TabId = 'rutas' | 'motobombas' | 'incidentes' | 'alertas';

export interface Bulletin {
  id: string;
  level: FloodLevel;
  /** Vía afectada (nombre) y, si se conoce, el tramo del grafo. */
  roadName: string;
  edgeId?: EdgeId;
  message: string;
  issuedAt: string; // ISO 8601
}

export interface ComparisonIndicator {
  id: 'poblacion-conectada' | 'hospitales-accesibles' | 'vias-nivel-3';
  /** Valores estimados "Antes" (sin motobombas) y "Después" (con K). */
  before: number;
  after: number;
  /** Máximo para escalar la barra; before y after están en [0, max]. */
  max: number;
  unit: 'personas' | 'hospitales' | 'vías';
}

export interface SimulationSnapshot {
  maxLevel: FloodLevel;
  ambulanceRoute: RouteResult | null;
  pumps: readonly PumpPlacement[];       // ranking; longitud <= K
  incidents: readonly IncidentReport[];
  bulletins: readonly Bulletin[];
  indicators: readonly [ComparisonIndicator, ComparisonIndicator, ComparisonIndicator];
}

export interface SimulationDataSource {
  getSnapshot(scenario: ScenarioId, hour: number, k: number): SimulationSnapshot;
}
```

Cuando el motor exista, solo se sustituye la instancia inyectada en `ViewerProvider`. La UI no cambia.

### Estado del visor (Req. 5.6, 5.7, 6.4, 6.5, 7.3, 7.6, 8.3)

```ts
export interface ViewerState {
  scenario: ScenarioId;  // inicial 'pronostico-48h'
  hour: number;          // entero 0..48, inicial 0
  k: number;             // entero 0..10, inicial 4
  view: ViewMode;        // inicial 'operador'
  tab: TabId;            // inicial 'rutas'
}

export type ViewerAction =
  | { type: 'setScenario'; scenario: ScenarioId }
  | { type: 'setHour'; hour: number }
  | { type: 'setK'; k: number }
  | { type: 'setView'; view: ViewMode }
  | { type: 'setTab'; tab: TabId };

export function viewerReducer(s: ViewerState, a: ViewerAction): ViewerState;
export function visibleTabs(view: ViewMode): readonly TabId[];
```

Reglas del reducer:
- `setHour` y `setK` truncan a entero y limitan al rango válido (0..48 y 0..10).
- `setView('ciudadano')` conserva `scenario`, `hour` y `k`. Si `tab === 'motobombas'`, pasa a `'rutas'` (Req. 6.5).
- `setTab` ignora pestañas que no estén en `visibleTabs(view)`.
- `visibleTabs('operador')` devuelve las cuatro pestañas. `visibleTabs('ciudadano')` devuelve `rutas`, `incidentes` y `alertas`.

### Funciones puras de presentación

| Función | Contrato | Req. |
|---|---|---|
| `formatHours(h)` | `0 → "+0 h"`, `12 → "+12 h"`. | 7.5 |
| `toPercent(value, max)` | Entero en [0, 100]; `max <= 0` devuelve 0. | 9.9 |
| `formatDelta(before, after)` | `"+n"`, `"−n"` o `"0"`; siempre con signo explícito salvo 0. | 9.3, 9.8 |
| `estimatedLabel(value, unit, gender)` | Texto con "estimado" o "estimada". | 9.4, 12.1 |
| `levelPresentation(level)` | `{ label: 'Nivel n', colorHex, tailwindClass, description }` con los hex del steering. | 5.2, 10.3, 10.7 |
| `normalizeBuildingHeight(raw)` | Altura finita y `> 0`, o `9`. | 3.2, 3.3 |
| `buildingColor(isHospital)` | `#06B6D4` si hospital; un slate oscuro distinto en otro caso. | 3.4, 4.1, 4.2 |
| `sortedPumpsLimit(pumps, k)` | Ranking recortado a K. | 8.6 |

`levelPresentation` usa la descripción "estimado 15 a 30 cm" solo para Nivel 2 y "mayor a 30 cm" solo para Nivel 3. Son las únicas cifras en centímetros permitidas (Req. 12.3).

### Componentes React

- **`FloatingPanel`**: contenedor con las clases `bg-slate-950/85 backdrop-blur-md border border-slate-800/80 shadow-2xl rounded-xl`. Lo usan los tres paneles, el tooltip de hospital y los mensajes de error (Req. 1.5, 10.1).
- **`MapCanvas`**: crea el `maplibregl.Map` en un `useEffect`, con `container` a `100vw x 100vh`, `center: [-79.8409, -6.7714]`, `zoom: 15`, `pitch: 55`, `bearing: -15`. Observa el tamaño con `ResizeObserver` y llama a `map.resize()` (Req. 1.3). Si el constructor lanza o el evento `error` ocurre antes de `load`, muestra el error en `FloatingPanel` (Req. 1.5).
- **`useBuildingsLayer`**: en `map.on('load')` añade la fuente `edificios` (GeoJSON desde `/data/edificios-chiclayo.geojson`) y la capa `fill-extrusion`. Al pasar el cursor sobre un hospital con nombre, muestra el tooltip (Req. 4.3).
- **`TopBar`**: título, `EmergencyIndicator` y `ViewSwitch` (un `radiogroup` accesible). Muestra avisos de basemap o GeoJSON fallidos (Req. 2.3, 3.5).
- **`EmergencyIndicator`**: usa `levelPresentation(snapshot.maxLevel)`. En Nivel 3 aplica `animate-pulse` (Req. 5.4) y respeta `motion-reduce:animate-none`.
- **`SimulationPanel`**: `<select>` o `radiogroup` de escenario, `<input type="range" min=0 max=48 step=1>` y `<input type="range" min=0 max=10 step=1>` para K. Cada control tiene `<label>` en español e ícono de lucide-react (`CloudRain`, `Clock`, `Droplets`). Los elementos nativos dan operación por teclado (Req. 7.9).
- **`RightPanel`**: lista de pestañas (`role="tablist"`), contenido de la pestaña activa con `overflow-y-auto` y `overscroll-contain` (Req. 8.10), y las tres `ComparisonCard`.
- **`ComparisonCard`**: dos barras con `role="progressbar"`, `aria-valuemin=0`, `aria-valuemax=100`, `aria-valuenow`. "Antes" en `#EF4444`, "Después" en `#10B981`. Valores con `tabular-nums` (Req. 9.x).

### Expresiones de estilo de la capa de edificios

```ts
const heightExpr = [
  'case',
  ['all', ['has', 'height'], ['>', ['to-number', ['get', 'height'], 0], 0]],
  ['to-number', ['get', 'height']],
  9,
] as const;

const colorExpr = ['case', ['==', ['get', 'isHospital'], true], '#06B6D4', '#1E293B'] as const;
```

`normalizeBuildingHeight` en TypeScript replica la regla de `heightExpr`. Los tests comparan ambas sobre el mismo conjunto de entradas para evitar divergencias. El color `#1E293B` (slate-800) mantiene contraste con el basemap oscuro y es distinto de cyan.

## Generación del GeoJSON de edificios

El archivo `public/data/edificios-chiclayo.geojson` no existe y no se dispone de un catastro. Se genera de forma **sintética, determinista y reproducible**. Las alturas y ubicaciones son ilustrativas (no representan edificios reales) y la documentación del archivo lo indica en `metadata`.

### Alternativas evaluadas

| Opción | Ventaja | Inconveniente |
|---|---|---|
| A. Generador sintético con semilla fija, volcado a archivo estático (elegida) | Funciona offline, determinista, el visor consume un archivo real y el flujo de fallo (Req. 3.5) es genuino | Edificios no reales |
| B. Extraer de OpenStreetMap vía Overpass | Datos reales | Depende de red y de un servicio externo; resultado cambia con el tiempo; incumple determinismo |
| C. Generar en memoria al iniciar | Sin script | No ejercita el camino de carga/fallo; oculta el contrato con un GeoJSON real |

La opción A conserva la interfaz de un GeoJSON real: reemplazar el archivo por datos de OSM después no exige cambios de código, solo respetar las propiedades `height`, `isHospital` y `name`.

### Algoritmo (`generateBuildings(seed, options): FeatureCollection<Polygon>`)

1. **Malla de manzanas.** Se cubre un recuadro centrado en `[-79.8409, -6.7714]` de aproximadamente 1.8 km × 1.4 km. Se divide en manzanas de ~80 m con calles de ~20 m entre ellas. Esto da un patrón urbano en damero, razonable para el centro de Chiclayo.
2. **Lotes.** Cada manzana se divide en 2 × 3 lotes. Un lote se omite con probabilidad baja (parques, solares), controlada por el PRNG.
3. **Footprint.** Cada lote produce un rectángulo con un pequeño retranqueo aleatorio. Metros a grados con `Δlat = m / 111_320` y `Δlng = m / (111_320 · cos(lat))`. El anillo se cierra (primer punto igual al último) y se orienta en sentido antihorario.
4. **Altura.** Se muestrea de una distribución discreta sesgada a edificios bajos: 70 % entre 6 y 12 m, 25 % entre 12 y 24 m y 5 % entre 24 y 40 m. Es un número finito `> 0`. Para ejercitar el Req. 3.3, un ~2 % de lotes **omite** la propiedad `height` o la deja `null`.
5. **Hospitales.** Una lista fija en `buildingSpecs.ts` coloca tres hospitales ilustrativos, con polígonos más grandes (~60 × 40 m), alturas de 18 a 30 m, `isHospital: true` y nombre. Los lotes de la malla que se solapan con ellos se descartan. Los nombres se toman de centros de salud de Chiclayo como referencia (por ejemplo, "Hospital Regional Lambayeque" y "Hospital Las Mercedes"); las posiciones son aproximadas.
6. **Propiedades de cada Feature:**

```json
{ "type": "Feature",
  "id": "bld-0042",
  "properties": { "name": "Hospital Regional Lambayeque", "height": 24, "isHospital": true },
  "geometry": { "type": "Polygon", "coordinates": [[[-79.84,-6.77],[...],[-79.84,-6.77]]] } }
```

Los edificios comunes tienen `isHospital: false` y no llevan `name`.

7. **PRNG.** `mulberry32(seed)` con semilla fija `20250101`. No se usa `Math.random`. Dado el mismo `seed` y `options`, la salida es idéntica byte a byte.
8. **Metadata.** La `FeatureCollection` incluye un miembro `metadata` con `generator`, `seed` y la nota "Datos sintéticos ilustrativos".

### Script y publicación

`scripts/generate-buildings.ts` importa `generateBuildings`, escribe el archivo con `JSON.stringify` (coordenadas redondeadas a 6 decimales) y se ejecuta con `npm run gen:buildings`. Requiere Node con soporte de TypeScript nativo (`node --experimental-strip-types`) o, si no está disponible, `tsx` como devDependency. El archivo generado se versiona para que `npm run dev` funcione sin pasos extra.

Como `generateBuildings` es una función pura sin DOM, también se importa desde Vitest para verificar propiedades del resultado (ver Correctness Properties).

### Fallo de carga (Req. 3.5)

El hook hace `fetch` con `AbortController`. Si la respuesta no es `ok`, el JSON es inválido o no es una `FeatureCollection`, el hook no añade la capa, deja visible el basemap y emite `buildingsError`. `TopBar` muestra "No se pudo cargar el GeoJSON de edificios" en español.

## Datos simulados (SimulatedDataSource)

`createSimulatedDataSource(): SimulationDataSource` es una función pura. Dada la tupla `(scenario, hour, k)`:

1. **Intensidad.** Una curva fija por escenario, `intensity(scenario, hour) ∈ [0, 1]`. Tormenta Moderada alcanza un pico bajo. El Niño Costero crece de forma sostenida. Pronóstico 48h tiene un pico intermedio hacia la hora 30.
2. **Nivel de cada tramo.** Los tramos de `fixtures.ts` (≈12 vías con `RoadEdge` y `level` base) suben de nivel al superar umbrales de intensidad que dependen de una "vulnerabilidad" fija por tramo. `maxLevel` es el máximo de esos niveles y de los niveles de los incidentes y boletines del instante.
3. **Antes y Después.** Los valores "Antes" salen de la intensidad. "Después" aplica una mejora monótona en K: `after = before + gain(K)` para población y hospitales (con tope en `max`), y `after = before − reduction(K)` para vías en Nivel 3 (con piso en 0). Con `K = 0`, `gain` y `reduction` valen 0, por lo que `after === before` (Req. 9.8).
4. **Ranking de motobombas.** Se ordena una lista fija de ubicaciones candidatas (`PumpPlacement`) por beneficio estimado descendente y se recorta a los primeros `k` (Req. 8.6).
5. **Ruta de ambulancia.** Un `RouteResult` calculado de forma fija sobre los tramos de ejemplo. `found = false` y `maxLevel = 3` si un tramo de la ruta alcanza Nivel 3 sin alternativa.
6. **Incidentes y boletines.** Subconjuntos de listas fijas filtrados por la hora (`reportedAt`/`issuedAt` relativos a la hora 0 de un instante base fijo).

No se usa `Date.now()` ni `Math.random()`. Todo lo variable depende solo de los argumentos, lo que garantiza la identidad de resultados ante entradas iguales (Req. 11.5).

## Data Models

Se reutilizan sin modificar `FloodLevel`, `RouteResult`, `PumpPlacement`, `IncidentReport`, `RoadEdge` y `LngLat` de `src/types/domain.ts`. Los tipos nuevos (`ScenarioId`, `ViewMode`, `TabId`, `Bulletin`, `ComparisonIndicator`, `SimulationSnapshot`, `ViewerState`) se definen en `src/data/` y `src/ui/state/`, para no tocar el contrato del dominio.

### Modelo de edificios

```ts
export interface BuildingProperties {
  name?: string;
  /** Altura en metros. Puede faltar o ser inválida en datos externos. */
  height?: number | null;
  isHospital: boolean;
}
export type BuildingFeature = GeoJSON.Feature<GeoJSON.Polygon, BuildingProperties>;
export type BuildingCollection = GeoJSON.FeatureCollection<GeoJSON.Polygon, BuildingProperties>;
```

Se añade `@types/geojson` si no viene incluido con `maplibre-gl`.

### Paleta (única fuente de verdad en `levels.ts`)

| Elemento | Hex |
|---|---|
| Nivel 1 | `#10B981` |
| Nivel 2 | `#F59E0B` |
| Nivel 3 | `#EF4444` |
| Cyan (rutas, motobombas activas, hospitales) | `#06B6D4` |
| Edificio común | `#1E293B` |

### Reglas de etiquetado (Req. 12)

- Toda cifra de simulación lleva el sufijo "estimado/estimada" mediante `estimatedLabel`.
- Los incidentes llevan la etiqueta "percepción ciudadana" junto a su nivel reportado.
- Ningún componente muestra `waterDepthM`. Los centímetros solo aparecen en las descripciones fijas de Nivel 2 y Nivel 3.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflexión de redundancia: el criterio 9.8 (K=0 implica Después = Antes) es un caso de la monotonía en K, pero tiene un contrato propio y se conserva como propiedad separada por ser un caso límite exacto. Los criterios 11.2 (completitud del snapshot) y 5.3 (nivel máximo) se combinaron en una propiedad de validez del snapshot. Las propiedades de porcentaje (9.9) y delta (9.3) se mantienen separadas por tener dominios distintos. Las propiedades de altura y color se fusionaron en las de estilo de edificios solo cuando comparten entrada.

### Property 1: Altura de edificio siempre válida

*For any* valor de entrada de altura (número finito, negativo, cero, `NaN`, `Infinity`, `null`, `undefined`, cadena), `normalizeBuildingHeight` devuelve un número finito mayor que 0. Devuelve el valor original si este es un número finito mayor que 0, y `9` en cualquier otro caso. Además, la expresión de estilo `heightExpr` evaluada sobre la misma entrada produce el mismo valor.

**Validates: Requirements 3.2, 3.3**

### Property 2: Color de edificio según tipo

*For any* edificio, `buildingColor(isHospital)` devuelve `#06B6D4` si y solo si `isHospital` es verdadero. Si es falso, devuelve un color distinto de `#06B6D4`.

**Validates: Requirements 3.4, 4.1, 4.2**

### Property 3: Nivel del indicador igual al máximo del snapshot

*For any* escenario, hora entera en [0, 48] y K entero en [0, 10], `snapshot.maxLevel` es un `FloodLevel` válido (1, 2 o 3) y es mayor o igual que el nivel de cada tramo, incidente y boletín incluidos en el snapshot.

**Validates: Requirements 5.3, 11.2**

### Property 4: Snapshot completo para toda combinación

*For any* escenario, hora entera en [0, 48] y K entero en [0, 10], `getSnapshot` devuelve un objeto con ruta (o `null` documentado), lista de motobombas, incidentes, boletines y exactamente tres indicadores, cuyas entidades cumplen los tipos de `domain.ts` (niveles en {1,2,3}, `radiusM > 0`, fechas ISO válidas).

**Validates: Requirements 11.1, 11.2**

### Property 5: Determinismo de los datos simulados

*For any* escenario, hora y K, dos llamadas consecutivas a `getSnapshot` con los mismos argumentos devuelven resultados estructuralmente iguales.

**Validates: Requirements 11.5**

### Property 6: El ranking de motobombas no supera K

*For any* escenario, hora y K en [0, 10], la cantidad de ubicaciones de motobombas en el snapshot es menor o igual que K, y es 0 cuando K es 0.

**Validates: Requirements 8.6**

### Property 7: Cambiar de vista conserva la simulación y deja una pestaña válida

*For any* `ViewerState` válido y cualquier `ViewMode` destino, `viewerReducer(state, setView(destino))` conserva `scenario`, `hour` y `k`, y el resultado cumple `visibleTabs(destino).includes(tab)`. Si el estado previo tenía `tab === 'motobombas'` y el destino es `ciudadano`, la pestaña resultante es `rutas`.

**Validates: Requirements 6.3, 6.4, 6.5**

### Property 8: Los controles se mantienen en su rango

*For any* número (incluyendo no enteros, negativos y fuera de rango), tras `setHour` el estado cumple `hour` entero en [0, 48], y tras `setK` cumple `k` entero en [0, 10].

**Validates: Requirements 7.4, 7.6**

### Property 9: Formato de horas

*For any* entero `h` en [0, 48], `formatHours(h)` es exactamente `"+" + h + " h"`.

**Validates: Requirements 7.5**

### Property 10: Porcentajes enteros en [0, 100]

*For any* `value` y `max`, con `value` en [0, max] y `max > 0`, `toPercent(value, max)` es un entero entre 0 y 100. Para entradas fuera de rango devuelve el valor limitado a [0, 100], y 0 cuando `max <= 0`.

**Validates: Requirements 9.9**

### Property 11: La diferencia lleva signo explícito

*For any* par de enteros `before` y `after`, `formatDelta(before, after)` empieza con `"+"` si `after > before`, con `"−"` si `after < before`, y es `"0"` si son iguales. El número que sigue al signo es el valor absoluto de `after − before`.

**Validates: Requirements 9.3**

### Property 12: Con K = 0 no hay mejora

*For any* escenario y hora, con K igual a 0, cada indicador del snapshot cumple `after === before`.

**Validates: Requirements 9.8**

### Property 13: Los indicadores son coherentes y monótonos en K

*For any* escenario, hora y K1 ≤ K2 en [0, 10], para cada indicador se cumple `0 <= before <= max` y `0 <= after <= max`. Para población conectada y hospitales con acceso, `after(K2) >= after(K1)`. Para vías en Nivel 3, `after(K2) <= after(K1)`. `before` no depende de K.

**Validates: Requirements 9.1, 9.2, 9.7**

### Property 14: Las cifras estimadas llevan la etiqueta

*For any* valor numérico y unidad, `estimatedLabel` devuelve un texto que contiene "estimado" o "estimada". Para cada incidente, el texto de nivel reportado contiene "percepción ciudadana".

**Validates: Requirements 9.4, 12.1, 12.4**

### Property 15: Presentación de nivel completa y sin depender solo del color

*For any* `FloodLevel` en {1, 2, 3}, `levelPresentation` devuelve una etiqueta `"Nivel n"` con el mismo n, y el color hexadecimal del steering para ese nivel. Los tres colores son distintos entre sí y distintos de cyan.

**Validates: Requirements 5.2, 10.3, 10.7**

### Property 16: Ningún texto del HUD expone centímetros por celda

*For any* escenario, hora y K, el texto serializado de las vistas puras de pestañas y tarjetas (cadenas producidas por las funciones de formato) no contiene el patrón `\d+\s?cm`, salvo las descripciones fijas de Nivel 2 ("15 a 30 cm") y Nivel 3 ("mayor a 30 cm").

**Validates: Requirements 12.2, 12.3**

### Property 17: Generación de edificios determinista

*For any* semilla y opciones, dos ejecuciones de `generateBuildings` producen una salida idéntica (misma serialización JSON).

**Validates: Requirements 3.1, 11.5**

### Property 18: Edificios generados bien formados

*For any* semilla, cada `Feature` del resultado es un `Polygon` con anillo cerrado de al menos 4 posiciones, todas dentro del recuadro de Chiclayo (con margen), `isHospital` booleano, y `height`, si está presente, es un número finito mayor que 0. El resultado incluye al menos un hospital con `name` y `isHospital: true`, y también al menos un edificio sin altura válida.

**Validates: Requirements 3.2, 3.3, 4.1, 4.3**

## Error Handling

| Situación | Detección | Comportamiento | Req. |
|---|---|---|---|
| Fallo al construir `Map` (WebGL no disponible) | `try/catch` en la creación y evento `error` previo a `load` | `FloatingPanel` central con "No se pudo iniciar el mapa 3D" y la causa resumida en español; el HUD sigue montado | 1.5 |
| Estilo del basemap no descargable | Evento `error` del mapa con fuente de estilo; `fetch` falla | Aviso en `TopBar`: "No se pudo cargar el mapa base"; los tres paneles siguen operativos | 2.3 |
| GeoJSON de edificios no cargable o inválido | `response.ok`, `try/catch` del JSON, verificación de `type === 'FeatureCollection'` | No se añade la capa; basemap visible; aviso en `TopBar` | 3.5 |
| Feature sin altura válida | Expresión de estilo | Altura 9 m | 3.3 |
| Hospital sin nombre | `properties.name` ausente | No se muestra tooltip | 4.3 |
| Acción del reducer con valor fuera de rango o no entero | Reducer | Se trunca y limita al rango | 7.4, 7.6 |
| Pestaña no permitida en la vista actual | `visibleTabs` | `setTab` ignorada | 6.3 |
| Pestaña sin elementos | Lista vacía | Mensaje "No hay datos para el escenario seleccionado" | 8.9 |
| Error de renderizado de un panel | `ErrorBoundary` por panel | Mensaje en el panel; el resto del HUD sigue funcionando | 1.5, 2.3 |

Los mensajes son en español y no incluyen trazas. La causa se resume a una línea. El fallo del basemap y el del GeoJSON son independientes y pueden aparecer a la vez.

## Testing Strategy

Se usa un enfoque dual. Las pruebas unitarias cubren ejemplos concretos, casos límite y la integración con el DOM. Las pruebas de propiedades cubren la lógica pura con muchas entradas generadas.

### Dónde aplica PBT

PBT aplica a la lógica pura: generador de edificios, proveedor de datos simulados, reducer, formato y normalización de estilo. **No aplica** a la renderización del mapa, el layout, los estilos visuales ni la descarga de recursos externos. Para eso se usan pruebas de ejemplo, de humo y de integración.

### Pruebas de propiedades

- Biblioteca: **fast-check** (`npm i -D fast-check`), ejecutada con Vitest. No se implementa PBT desde cero.
- Cada propiedad de la sección Correctness Properties se implementa con **una sola** prueba de propiedades.
- Mínimo **100 iteraciones** por prueba (`fc.assert(..., { numRuns: 100 })`).
- Cada prueba lleva un comentario con la etiqueta: `Feature: 02-visor-3d-hud, Property N: <texto de la propiedad>`.
- Generadores principales: `fc.constantFrom('pronostico-48h','tormenta-moderada','nino-costero')`, `fc.integer({min:0,max:48})`, `fc.integer({min:0,max:10})`, `fc.anything()` para alturas inválidas, `fc.double({noNaN:false})` para números arbitrarios y `fc.integer()` para semillas.
- Archivos: `src/data/**/*.test.ts` y `src/ui/lib/*.test.ts`, `src/ui/state/*.test.ts`.

### Pruebas unitarias y de ejemplo

Se mantienen pocas y enfocadas:

- `viewerReducer`: estado inicial (escenario "Pronóstico 48h", hora 0, K 4, vista operador, pestaña rutas). Req. 5.7, 7.3, 7.6, 8.3.
- `visibleTabs('operador')` y `visibleTabs('ciudadano')`. Req. 6.1, 6.3.
- `levelPresentation` para los tres niveles. Req. 5.2.
- Componentes con Testing Library (jsdom, con `maplibre-gl` simulado): barra superior con título y conmutador (5.1, 5.5, 5.8); pulso solo en Nivel 3 (5.4); ocultar panel izquierdo en vista ciudadano (6.2); pestañas con ícono y contenido exclusivo (8.2, 8.4); mensaje de pestaña vacía (8.9); `role="progressbar"` con `aria-value*` (9.10); colores de barras (9.6); `tabular-nums` presente (9.5, 10.5); ausencia de clases `bg-white` y `bg-blue-*` en el árbol renderizado (10.2); etiquetas e íconos del panel izquierdo (7.8); `Tab`/flechas sobre los controles (7.9).
- Mapa con `maplibre-gl` simulado: opciones de creación (centro, pitch 55, bearing −15) (1.2, 1.4); `resize` ante cambio de tamaño (1.3); camino de error de inicialización (1.5); fallo de estilo y de GeoJSON (2.3, 3.5); la capa se añade con la expresión de altura y color esperados (3.1, 3.4); tooltip de hospital con nombre (4.3).

### Pruebas de humo e integración

- `tsc -b` con TypeScript estricto y regla ESLint `@typescript-eslint/no-explicit-any` en error (11.6).
- Regla ESLint `no-restricted-imports` en `src/data/` y `src/engine/` (11.3).
- Una prueba manual o con navegador real, con red, que confirme que el basemap Carto Dark Matter de OpenFreeMap carga y que las calles y etiquetas se ven (2.1, 2.2). No se automatiza en CI por depender de un servicio externo.
- Comprobación de contraste ≥ 4.5:1 en los textos de los paneles. Se verifica con una función de cálculo de contraste sobre pares de colores definidos (texto `slate-100`/`slate-300` sobre `slate-950`) y una revisión visual (10.8).

### Criterios sin prueba automatizada

Los criterios sobre tiempos de 200 ms (5.3, 7.7, 9.7) se cubren por diseño: la actualización es síncrona y no hay llamadas de red. Se comprueba en una prueba de ejemplo que el cambio de estado se refleja en el mismo ciclo de render. Los criterios de aspecto (Req. 10.1, 10.4, 10.6) se revisan visualmente.
