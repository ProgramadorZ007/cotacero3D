import { defineStorage } from '@aws-amplify/backend';
import { clasificarFoto } from '../functions/clasificar-foto/resource';

/**
 * Bucket de fotos de incidentes.
 * - guest: lee y sube en public/reports/* (sin delete). El cliente sube siempre a
 *   public/reports/<uuid-v4>.jpg (amplifyCloudAdapter.ts), así no puede adivinar ni pisar la
 *   foto de otro reporte. El tamaño lo limita el cliente comprimiendo a ≤1024 px; la Lambda
 *   además ignora objetos de más de 3.75 MB.
 *
 * Límites conocidos (fuera de alcance del hackatón): un guest con credenciales del Identity
 * Pool podría subir objetos arbitrarios o sobrescribir una clave si la conoce. No hay WAF,
 * límite de tamaño por política ni cuota por identidad. Mitigaciones futuras: subida por URL
 * prefirmada con Content-Length máximo, regla de ciclo de vida que expire public/reports/,
 * y versionado del bucket.
 * - COER: solo lectura.
 * - Lambda clasificar-foto: solo lectura (s3:GetObject) para enviar la imagen a Bedrock.
 *
 * El nombre define la variable de entorno que recibe la Lambda: COTACERO_FOTOS_BUCKET_NAME.
 */
export const storage = defineStorage({
  name: 'cotaceroFotos',
  access: (allow) => ({
    'public/reports/*': [
      allow.guest.to(['read', 'write']),
      allow.groups(['COER']).to(['read']),
      allow.resource(clasificarFoto).to(['read']),
    ],
  }),
});
