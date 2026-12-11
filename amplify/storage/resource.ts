import { defineStorage } from '@aws-amplify/backend';
import { clasificarFoto } from '../functions/clasificar-foto/resource';

/**
 * Bucket de fotos de incidentes.
 * - guest: lee y sube en public/reports/* (sin delete). El tamaño lo limita el cliente
 *   comprimiendo a ≤1024 px; la Lambda además ignora objetos de más de 3.75 MB.
 * - COER: solo lectura.
 * - Lambda clasificar-foto: solo lectura (s3:GetObject) para enviar la imagen a Bedrock.
 *
 * El nombre define la variable de entorno que recibe la Lambda: cotaceroFotos_BUCKET_NAME.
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
