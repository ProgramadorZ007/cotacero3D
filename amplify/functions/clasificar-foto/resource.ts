import { defineFunction } from '@aws-amplify/backend';

/**
 * Lambda clasificar-foto.
 * Disparo: DynamoDB Streams de la tabla Report, solo eventos INSERT (ver amplify/backend.ts).
 * No necesita que el guest tenga update: escribe con su propio rol IAM.
 */
export const clasificarFoto = defineFunction({
  name: 'clasificar-foto',
  entry: './handler.ts',
  timeoutSeconds: 30,
  memoryMB: 512,
  runtime: 22,
  environment: {
    MODEL_ID: 'us.amazon.nova-lite-v1:0',
    BEDROCK_REGION: 'us-east-1',
  },
});
