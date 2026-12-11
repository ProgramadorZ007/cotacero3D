import { describe, expect, it } from 'vitest';
import { classifyLocally } from './localClassifier';

const now = new Date('2026-02-14T12:00:00.000Z');

describe('classifyLocally', () => {
  it('siempre marca la sugerencia como local y SUGERIDO', () => {
    const s = classifyLocally({ incidentType: 'aniego_no_registrado' }, now);
    expect(s).toMatchObject({ source: 'FALLBACK_LOCAL', status: 'SUGERIDO', severity: 2, urgency: 'MEDIA' });
  });

  it('sube a Nivel 3 y urgencia ALTA con agua profunda', () => {
    expect(classifyLocally({ incidentType: 'aniego_no_registrado', description: 'El agua llega a la RODILLA' }, now)).toMatchObject({ severity: 3, urgency: 'ALTA' });
  });

  it('baja a Nivel 1 con acumulación leve', () => {
    expect(classifyLocally({ incidentType: 'aniego_no_registrado', description: 'solo un charco leve' }, now).severity).toBe(1);
  });

  it('poste caído con agua es Nivel 3 ALTA', () => {
    expect(classifyLocally({ incidentType: 'poste_cable_caido', description: 'cable en el agua' }, now)).toMatchObject({ severity: 3, urgency: 'ALTA' });
  });

  it('vía bloqueada es Nivel 3', () => {
    expect(classifyLocally({ incidentType: 'via_puente_bloqueado' }, now).severity).toBe(3);
  });

  it('cerca de un hospital la urgencia es ALTA', () => {
    expect(classifyLocally({ incidentType: 'aniego_no_registrado', locationLabel: 'Hospital Regional' }, now).urgency).toBe('ALTA');
  });

  it('la confianza local es baja (≤ 0.65)', () => {
    const s = classifyLocally({ incidentType: 'poste_cable_caido', description: 'chispas en el agua cerca del colegio' }, now);
    expect(s.confidence).toBeLessThanOrEqual(0.65);
  });

  it('la justificación nunca trae centímetros exactos', () => {
    const text = classifyLocally({ incidentType: 'aniego_no_registrado', description: 'rodilla' }, now).justification;
    expect(text.replace(/(?:\d+\s*[–-]\s*\d+|>\s*\d+)\s*cm\s+estimado/g, '')).not.toMatch(/\d+(?:[.,]\d+)?\s*cm/);
  });
});
