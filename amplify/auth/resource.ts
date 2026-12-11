import { defineAuth } from '@aws-amplify/backend';

/**
 * Auth mínima para CotaCero (us-east-1).
 * - Invitados (Cognito Identity Pool, identidades no autenticadas): activos por defecto en Gen 2.
 *   Permiten el selector rápido de rol y los reportes ciudadanos sin login.
 * - Grupo COER: operadores que podrán confirmar o descartar en la nube (requiere login con email).
 *   Mientras la UI no tenga login, confirmar y descartar son acciones locales.
 */
export const auth = defineAuth({
  loginWith: { email: true },
  groups: ['COER'],
});
