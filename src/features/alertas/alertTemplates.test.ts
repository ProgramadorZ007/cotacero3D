import { describe, expect, it } from 'vitest';
import { createTriajeStore } from '../triaje/triajeStore';
import type { TriageReport } from '../triaje/types';
import {
  buildBulletin,
  buildCoerBulletin,
  buildSmsAlert,
  containsExactCentimeters,
  formatLimaDateTime,
  generateExecutiveSummary,
  type AlternateRoute,
  type BulletinInput,
} from './alertTemplates';

const generatedAt = new Date('2026-02-14T11:45:00.000Z');
const routes: AlternateRoute[] = [{ label: 'Ruta alterna A', description: 'Av. Grau → Av. Luis Gonzales', profile: 'ambulancia' }];

/** Regex independiente: tras quitar los rangos oficiales no debe quedar ningún "<número> cm". */
const OFFICIAL_RANGES = /(?:\d+\s*[–-]\s*\d+|>\s*\d+)\s*cm\s+estimado/g;
const EXACT_CM = /\d+(?:[.,]\d+)?\s*(?:cm|cent[ií]metros?)/i;

function scenario(): readonly TriageReport[] {
  let n = 0;
  const store = createTriajeStore({ storage: null, now: () => generatedAt, idFactory: () => `r-${++n}` });
  store.confirmReport('demo-bolognesi', 3);
  store.confirmReport('demo-saenz-pena', 2);
  store.discardReport('demo-elvira-garcia');
  // La descripción ciudadana trae centímetros exactos: no debe filtrarse al boletín.
  const r = store.createReport({ position: [-79.8636, -6.7569], incidentType: 'aniego_no_registrado', description: 'el agua tiene 32 cm, unos 18.4 cm en la vereda', locationLabel: 'Hospital Regional Lambayeque (Av. Leguía)' });
  store.confirmReport(r.id, 3);
  return store.getReports();
}

const input = (): BulletinInput => ({ reports: scenario(), generatedAt, alternateRoutes: routes });

describe('alertTemplates: determinismo', () => {
  it('misma entrada, mismo texto en ambos canales', () => {
    for (const channel of ['SMS_WHATSAPP', 'COMUNICADO_COER'] as const) {
      expect(buildBulletin(channel, input()).text).toBe(buildBulletin(channel, input()).text);
    }
  });

  it('formatea la hora de Lima (UTC−5) sin depender del equipo', () => {
    expect(formatLimaDateTime(generatedAt)).toBe('14/02/2026 06:45');
    expect(formatLimaDateTime(new Date('2026-02-15T03:05:00.000Z'))).toBe('14/02/2026 22:05');
  });
});

describe('alertTemplates: contenido', () => {
  it('SMS lista solo calles confirmadas en Nivel 2–3 con rangos estimados', () => {
    const sms = buildSmsAlert(input());
    expect(sms.overallLevel).toBe(3);
    expect(sms.text).toContain('ALERTA');
    expect(sms.text).toContain('Av. Francisco Bolognesi con Av. José Balta: Nivel 3 (>30 cm estimado, vía bloqueada)');
    expect(sms.text).toContain('Av. Sáenz Peña con Av. Elías Aguirre: Nivel 2 (15–30 cm estimado)');
    expect(sms.text).toContain('Ruta alterna A');
    expect(sms.text).not.toContain('Elvira');
    expect(sms.text).toContain('Niveles estimados');
    expect(sms.text.length).toBeLessThan(buildCoerBulletin(input()).text.length);
  });

  it('Comunicado COER incluye situación, vías, recomendaciones y aviso de estimación', () => {
    const coer = buildCoerBulletin(input());
    expect(coer.confirmedCount).toBe(3);
    expect(coer.text).toContain('COMUNICADO COER CHICLAYO');
    expect(coer.text).toContain('Situación general: Nivel 3 (Rojo): crítico, >30 cm estimado, vía bloqueada.');
    expect(coer.text).toContain('riesgo eléctrico');
    expect(coer.text).toContain('no son mediciones exactas');
    expect(coer.streets.map((s) => s.label)[0]).toBe('Av. Francisco Bolognesi con Av. José Balta');
  });

  it('sin confirmados el SMS informa que no hay vías afectadas', () => {
    const sms = buildSmsAlert({ reports: [], generatedAt });
    expect(sms.overallLevel).toBe(1);
    expect(sms.text).toContain('Sin vías afectadas confirmadas');
  });
});

describe('alertTemplates: nunca centímetros exactos', () => {
  it('ningún canal imprime centímetros fuera de los rangos estimados', () => {
    for (const channel of ['SMS_WHATSAPP', 'COMUNICADO_COER'] as const) {
      const text = buildBulletin(channel, input()).text;
      expect(containsExactCentimeters(text)).toBe(false);
      expect(text.replace(OFFICIAL_RANGES, '')).not.toMatch(EXACT_CM);
      expect(text).not.toMatch(/\b32 cm\b|18[.,]4 cm/);
    }
  });

  it('containsExactCentimeters detecta medidas exactas y acepta los rangos oficiales', () => {
    expect(containsExactCentimeters('agua de 32 cm')).toBe(true);
    expect(containsExactCentimeters('18.4 cm en la vereda')).toBe(true);
    expect(containsExactCentimeters('unos 20 centímetros')).toBe(true);
    expect(containsExactCentimeters('Nivel 2 (15–30 cm estimado)')).toBe(false);
    expect(containsExactCentimeters('Nivel 3 (>30 cm estimado)')).toBe(false);
  });
});

describe('generateExecutiveSummary', () => {
  it('sin conector usa la plantilla determinista', async () => {
    const a = await generateExecutiveSummary(input());
    const b = await generateExecutiveSummary(input());
    expect(a.source).toBe('PLANTILLA_LOCAL');
    expect(a.text).toBe(b.text);
    expect(containsExactCentimeters(a.text)).toBe(false);
  });

  it('usa Bedrock si responde bien y recibe el modelo Nova Lite', async () => {
    let model = '';
    const s = await generateExecutiveSummary(input(), {
      invoke: (_prompt, modelId) => {
        model = modelId;
        return Promise.resolve('Dos vías bloqueadas en Nivel 3 (>30 cm estimado).');
      },
    });
    expect(s.source).toBe('AI_BEDROCK');
    expect(model).toBe('us.amazon.nova-lite-v1:0');
  });

  it('rechaza respuestas de IA con centímetros exactos', async () => {
    const s = await generateExecutiveSummary(input(), { invoke: () => Promise.resolve('El agua alcanza 32 cm.') });
    expect(s.source).toBe('PLANTILLA_LOCAL');
  });

  it('cae a la plantilla si el conector falla o expira', async () => {
    expect((await generateExecutiveSummary(input(), { invoke: () => Promise.reject(new Error('503')) })).source).toBe('PLANTILLA_LOCAL');
    const hanging = await generateExecutiveSummary(input(), { invoke: () => new Promise<string>(() => undefined), timeoutMs: 20 });
    expect(hanging.source).toBe('PLANTILLA_LOCAL');
  });
});
