import { describe, expect, it } from 'vitest';
import {
  TRIAGE_TOOL_INPUT_SCHEMA,
  imageFormatFromKey,
  parseTriageToolInput,
  stripExactCentimeters,
  tableNameFromStreamArn,
  validateNewReport,
} from './triage';

describe('parseTriageToolInput', () => {
  const valid = { tipo: 'aniego_no_registrado', severidad: 3, urgencia: 'ALTA', confianza: 0.8, justificacion: 'Calzada cubierta.' };

  it('acepta el input estructurado del toolUse', () => {
    expect(parseTriageToolInput(valid)).toEqual(valid);
  });

  it('rechaza valores fuera del esquema', () => {
    expect(parseTriageToolInput({ ...valid, severidad: 4 })).toBeNull();
    expect(parseTriageToolInput({ ...valid, urgencia: 'CRITICA' })).toBeNull();
    expect(parseTriageToolInput({ ...valid, tipo: 'incendio' })).toBeNull();
    expect(parseTriageToolInput({ ...valid, justificacion: '  ' })).toBeNull();
    expect(parseTriageToolInput('```json {"severidad":3} ```')).toBeNull();
    expect(parseTriageToolInput(undefined)).toBeNull();
  });

  it('limita la confianza a 0–1 y elimina centímetros exactos', () => {
    const parsed = parseTriageToolInput({ ...valid, confianza: 1.7, justificacion: 'El agua llega a 35 cm.' });
    expect(parsed?.confianza).toBe(1);
    expect(parsed?.justificacion).not.toMatch(/35 cm/);
  });

  it('el esquema exige los cinco campos', () => {
    expect(TRIAGE_TOOL_INPUT_SCHEMA.required).toEqual(['tipo', 'severidad', 'urgencia', 'confianza', 'justificacion']);
  });
});

describe('stripExactCentimeters', () => {
  it('conserva los rangos oficiales', () => {
    expect(stripExactCentimeters('Nivel 2 (15–30 cm estimado)')).toBe('Nivel 2 (15–30 cm estimado)');
    expect(stripExactCentimeters('Nivel 3 (>30 cm estimado)')).toBe('Nivel 3 (>30 cm estimado)');
  });

  it('reemplaza medidas exactas', () => {
    expect(stripExactCentimeters('unos 18.4 cm')).not.toMatch(/18\.4 cm/);
  });
});

describe('utilidades de la Lambda', () => {
  it('obtiene el nombre de la tabla del ARN del stream', () => {
    expect(tableNameFromStreamArn('arn:aws:dynamodb:us-east-1:123456789012:table/Report-abc-NONE/stream/2026-02-14T00:00:00.000')).toBe('Report-abc-NONE');
    expect(tableNameFromStreamArn(undefined)).toBeNull();
  });

  it('valida tipo, coordenadas y prefijo de la foto', () => {
    const base = { id: '1', lat: -6.7788, lng: -79.8398, tipoIncidente: 'aniego_no_registrado' };
    expect(validateNewReport({ ...base, s3Key: 'public/reports/a.jpg' })).toMatchObject({ ok: true, s3Key: 'public/reports/a.jpg' });
    expect(validateNewReport({ ...base, s3Key: 'private/otro.jpg' })).toMatchObject({ ok: true, s3Key: null });
    expect(validateNewReport({ ...base, s3Key: 'public/reports/../x' })).toMatchObject({ ok: true, s3Key: null });
    expect(validateNewReport({ ...base, lat: -12.05, lng: -77.04 })).toMatchObject({ ok: false });
    expect(validateNewReport({ ...base, tipoIncidente: 'otro' })).toMatchObject({ ok: false });
  });

  it('detecta el formato de imagen', () => {
    expect(imageFormatFromKey('public/reports/a.jpg', 'image/jpeg')).toBe('jpeg');
    expect(imageFormatFromKey('public/reports/a.png', undefined)).toBe('png');
  });
});
