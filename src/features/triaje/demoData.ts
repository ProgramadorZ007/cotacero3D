/**
 * Reportes de demostración de Chiclayo sobre cruces reales del grafo vial (ver
 * chiclayoLocations.ts) y fechas de la temporada de lluvias (febrero).
 * Las fotos son SVG livianos en Data URI: no dependen de la red.
 */
import { CHICLAYO_KNOWN_LOCATIONS, type KnownLocation } from './chiclayoLocations';
import type { TriageReport } from './types';

function location(id: string): KnownLocation {
  const found = CHICLAYO_KNOWN_LOCATIONS.find((l) => l.id === id);
  if (!found) throw new Error(`Ubicación de demo desconocida: ${id}`);
  return found;
}

/** Placeholder SVG seguro (sin recursos externos). */
export function placeholderPhoto(title: string, accent: string): string {
  const safe = title.replace(/[<>&"']/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">` +
    `<rect width="320" height="200" fill="#0f172a"/>` +
    `<path d="M0 150 Q80 130 160 150 T320 150 V200 H0Z" fill="${accent}" opacity="0.45"/>` +
    `<path d="M0 165 Q80 145 160 165 T320 165 V200 H0Z" fill="${accent}" opacity="0.7"/>` +
    `<text x="16" y="34" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="15">${safe}</text>` +
    `<text x="16" y="56" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">Foto de demostración</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function demoReport(
  id: string,
  locId: string,
  partial: Pick<TriageReport, 'incidentType' | 'description' | 'reportedAt' | 'reportedLevel' | 'suggestion'>,
  accent: string,
): TriageReport {
  const loc = location(locId);
  return {
    id,
    position: loc.position,
    nearestEdgeId: loc.edgeIds[0],
    locationLabel: loc.label,
    affectedEdgeIds: loc.edgeIds,
    status: 'pendiente',
    triageStatus: 'PENDIENTE',
    photoDataUrl: placeholderPhoto(loc.label, accent),
    photoEvicted: false,
    syncState: 'LOCAL',
    ...partial,
  };
}

const AMBER = '#F59E0B';
const CRIMSON = '#EF4444';

/** Crea siempre objetos nuevos para que resetDemoData no comparta referencias. */
export function createDemoReports(): TriageReport[] {
  return [
    demoReport(
      'demo-bolognesi',
      'bolognesi',
      {
        incidentType: 'aniego_no_registrado',
        description: 'El agua llega a la rodilla, los autos no pasan hacia Balta.',
        reportedAt: '2026-02-14T11:10:00.000Z',
        reportedLevel: 3,
        suggestion: {
          severity: 3,
          urgency: 'ALTA',
          confidence: 0.82,
          justification: 'Calzada cubierta en ambos sentidos y vehículos detenidos. Nivel 3 estimado (>30 cm estimado).',
          source: 'AI_BEDROCK',
          suggestedType: 'aniego_no_registrado',
          status: 'SUGERIDO',
          suggestedAt: '2026-02-14T11:10:20.000Z',
        },
      },
      CRIMSON,
    ),
    demoReport(
      'demo-hospital',
      'hospital-las-mercedes',
      {
        incidentType: 'aniego_no_registrado',
        description: 'Acceso de ambulancias a emergencia del hospital cubierto de agua.',
        reportedAt: '2026-02-14T11:40:00.000Z',
        reportedLevel: 3,
        suggestion: {
          severity: 3,
          urgency: 'ALTA',
          confidence: 0.6,
          justification: 'Aniego reportado por ciudadano; afecta un servicio esencial. Nivel 3 estimado (>30 cm estimado, vía bloqueada). Sugerencia heurística local, requiere validación del operador.',
          source: 'FALLBACK_LOCAL',
          suggestedType: 'aniego_no_registrado',
          status: 'SUGERIDO',
          suggestedAt: '2026-02-14T11:40:01.000Z',
        },
      },
      CRIMSON,
    ),
    demoReport(
      'demo-saenz-pena',
      'saenz-pena',
      {
        incidentType: 'poste_cable_caido',
        description: 'Cable de alumbrado colgando sobre la pista, sin chispas.',
        reportedAt: '2026-02-14T11:25:00.000Z',
        reportedLevel: 2,
        suggestion: {
          severity: 2,
          urgency: 'ALTA',
          confidence: 0.74,
          justification: 'Cable suelto sobre un carril; paso restringido y riesgo eléctrico. Nivel 2 estimado.',
          source: 'AI_BEDROCK',
          suggestedType: 'poste_cable_caido',
          status: 'SUGERIDO',
          suggestedAt: '2026-02-14T11:25:15.000Z',
        },
      },
      AMBER,
    ),
    demoReport(
      'demo-elvira-garcia',
      'elvira-garcia',
      {
        incidentType: 'aniego_no_registrado',
        description: 'Agua acumulada en el carril derecho, se puede pasar despacio.',
        reportedAt: '2026-02-14T10:50:00.000Z',
        reportedLevel: 2,
        suggestion: {
          severity: 2,
          urgency: 'MEDIA',
          confidence: 0.4,
          justification: 'Aniego reportado por ciudadano. Nivel 2 estimado (15–30 cm estimado). Sugerencia heurística local, requiere validación del operador.',
          source: 'FALLBACK_LOCAL',
          suggestedType: 'aniego_no_registrado',
          status: 'SUGERIDO',
          suggestedAt: '2026-02-14T10:50:01.000Z',
        },
      },
      AMBER,
    ),
  ];
}
