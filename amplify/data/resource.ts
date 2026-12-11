import { type ClientSchema, a, defineData } from '@aws-amplify/backend';

/**
 * Modelo Report (M4). Consistente con src/features/triaje/types.ts:
 *  - lat/lng: posición WGS84 (en el cliente es LngLat = [lng, lat]).
 *  - tipoIncidente: aniego_no_registrado | via_puente_bloqueado | poste_cable_caido.
 *  - estado: PENDIENTE | CONFIRMADO | DESCARTADO (null se trata como PENDIENTE).
 *  - severidadSugerida / severidadFinal: nivel operativo 1–3 (nunca centímetros).
 *  - urgencia: BAJA | MEDIA | ALTA. confianza: 0–1. origenSugerencia: AI_BEDROCK | FALLBACK_LOCAL.
 *
 * REGLA DE SEGURIDAD: el rol guest SOLO tiene create y read en el modelo. Nunca update ni delete.
 * Además, los campos de triaje tienen reglas por campo: el guest solo puede leerlos, así que
 * no puede fijar severidades ni estado al crear. Los escribe la Lambda clasificar-foto con su
 * rol IAM (DynamoDB UpdateItem) o un operador del grupo COER.
 * Se usan a.string() en lugar de a.enum() para poder aplicar reglas por campo; la Lambda valida valores.
 */
const schema = a.schema({
  Report: a
    .model({
      clientReportId: a.string().required(),
      lat: a.float().required(),
      lng: a.float().required(),
      tipoIncidente: a.string().required(),
      descripcion: a.string(),
      etiquetaUbicacion: a.string(),
      s3Key: a.string(),
      affectedEdgeIds: a.string().array(),
      reportadoEn: a.datetime().required(),

      // Campos de triaje: guest solo lectura.
      estado: a.string().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read', 'update'])]),
      tipoSugerido: a.string().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      severidadSugerida: a.integer().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      severidadFinal: a.integer().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read', 'update'])]),
      urgencia: a.string().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      confianza: a.float().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      justificacion: a.string().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      origenSugerencia: a.string().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      sugeridoEn: a.datetime().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read'])]),
      notaOperador: a.string().authorization((allow) => [allow.guest().to(['read']), allow.group('COER').to(['read', 'update'])]),
    })
    .authorization((allow) => [
      allow.guest().to(['create', 'read']),
      allow.group('COER').to(['read', 'update']),
    ]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    // Las llamadas guest usan el Identity Pool (IAM).
    defaultAuthorizationMode: 'identityPool',
  },
});
