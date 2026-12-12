/**
 * Lambda clasificar-foto (Node 22, timeout 30 s).
 *
 * Disparo: DynamoDB Streams de la tabla Report, filtrado a INSERT en el event source mapping.
 * Por cada reporte nuevo:
 *   1. Valida tipo, coordenadas y s3Key (solo public/reports/).
 *   2. s3:GetObject de la foto.
 *   3. Bedrock Converse con us.amazon.nova-lite-v1:0 y toolConfig (esquema JSON estricto).
 *   4. UpdateItem en DynamoDB con su rol IAM. Si Bedrock o S3 fallan, escribe la sugerencia
 *      del clasificador local para que el reporte nunca quede sin sugerencia.
 * Nunca confirma un reporte: estado queda PENDIENTE (o DESCARTADO si los datos son inválidos).
 */
import type { DynamoDBBatchResponse, DynamoDBRecord, DynamoDBStreamEvent, Handler } from 'aws-lambda';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type ToolConfiguration,
} from '@aws-sdk/client-bedrock-runtime';
import { ConditionalCheckFailedException, DynamoDBClient, type AttributeValue } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { classifyLocally } from '../../../src/features/triaje/localClassifier';
import {
  MAX_IMAGE_BYTES,
  SYSTEM_PROMPT,
  TRIAGE_TOOL_INPUT_SCHEMA,
  TRIAGE_TOOL_NAME,
  buildUserContext,
  imageFormatFromKey,
  parseTriageToolInput,
  tableNameFromStreamArn,
  validateNewReport,
  type NewReportImage,
  type VisionTriage,
} from './triage';

const MODEL_ID = process.env.MODEL_ID ?? 'us.amazon.nova-lite-v1:0';
const BEDROCK_REGION = process.env.BEDROCK_REGION ?? 'us-east-1';
// Amplify Gen 2 inyecta el bucket como <NOMBRE_EN_SNAKE>_BUCKET_NAME (verificado en la Lambda desplegada).
const BUCKET_NAME = process.env.COTACERO_FOTOS_BUCKET_NAME;

// Clientes fuera del handler para reutilizar conexiones entre invocaciones.
const s3 = new S3Client({});
const bedrock = new BedrockRuntimeClient({ region: BEDROCK_REGION, maxAttempts: 3, retryMode: 'adaptive' });
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });

const TOOL_CONFIG: ToolConfiguration = {
  tools: [
    {
      toolSpec: {
        name: TRIAGE_TOOL_NAME,
        description: 'Registra la sugerencia de triaje de un reporte ciudadano.',
        inputSchema: { json: TRIAGE_TOOL_INPUT_SCHEMA },
      },
    },
  ],
  toolChoice: { tool: { name: TRIAGE_TOOL_NAME } },
};

type SuggestionWrite = {
  severidadSugerida: number;
  urgencia: string;
  confianza: number;
  justificacion: string;
  origenSugerencia: 'AI_BEDROCK' | 'FALLBACK_LOCAL';
  tipoSugerido: string;
};

async function readPhoto(key: string): Promise<{ bytes: Uint8Array; contentType?: string } | null> {
  if (!BUCKET_NAME) {
    console.error('Falta COTACERO_FOTOS_BUCKET_NAME: no se puede leer la foto');
    return null;
  }
  const object = await s3.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
  if (!object.Body) return null;
  if ((object.ContentLength ?? 0) > MAX_IMAGE_BYTES) {
    await object.Body.transformToByteArray(); // se consume el stream para liberar el socket
    return null;
  }
  return { bytes: await object.Body.transformToByteArray(), contentType: object.ContentType };
}

async function classifyWithBedrock(bytes: Uint8Array, format: 'jpeg' | 'png' | 'webp' | 'gif', context: string): Promise<VisionTriage | null> {
  const content: ContentBlock[] = [{ image: { format, source: { bytes } } }, { text: context }];
  const response = await bedrock.send(
    new ConverseCommand({
      modelId: MODEL_ID,
      system: [{ text: SYSTEM_PROMPT }],
      messages: [{ role: 'user', content }],
      toolConfig: TOOL_CONFIG,
      inferenceConfig: { maxTokens: 400, temperature: 0 },
    }),
  );
  // Se lee el input estructurado del toolUse; no se parsea texto ni Markdown.
  const toolUse = response.output?.message?.content?.find((block) => block.toolUse?.name === TRIAGE_TOOL_NAME)?.toolUse;
  const parsed = parseTriageToolInput(toolUse?.input);
  // Evidencia auditable (sin imagen ni texto del ciudadano): modelo, stopReason, tokens y validez del toolUse.
  console.log(
    JSON.stringify({
      evento: parsed ? 'bedrock_tooluse_ok' : 'bedrock_tooluse_invalido',
      modelId: MODEL_ID,
      stopReason: response.stopReason,
      toolUse: Boolean(toolUse),
      inputTokens: response.usage?.inputTokens,
      outputTokens: response.usage?.outputTokens,
      latencyMs: response.metrics?.latencyMs,
      severidad: parsed?.severidad,
      urgencia: parsed?.urgencia,
      confianza: parsed?.confianza,
    }),
  );
  return parsed;
}

async function writeSuggestion(table: string, id: string, s: SuggestionWrite): Promise<void> {
  const now = new Date().toISOString();
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: table,
        Key: { id },
        UpdateExpression:
          'SET severidadSugerida = :s, urgencia = :u, confianza = :c, justificacion = :j, origenSugerencia = :o, tipoSugerido = :t, sugeridoEn = :now, updatedAt = :now, estado = if_not_exists(estado, :pend)',
        // No pisa reportes que un operador ya procesó.
        ConditionExpression: 'attribute_exists(id) AND (attribute_not_exists(estado) OR estado = :pend)',
        ExpressionAttributeValues: {
          ':s': s.severidadSugerida,
          ':u': s.urgencia,
          ':c': s.confianza,
          ':j': s.justificacion,
          ':o': s.origenSugerencia,
          ':t': s.tipoSugerido,
          ':now': now,
          ':pend': 'PENDIENTE',
        },
      }),
    );
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return;
    throw error;
  }
}

async function discardInvalid(table: string, id: string, reason: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: table,
        Key: { id },
        UpdateExpression: 'SET estado = :d, justificacion = :j, updatedAt = :now',
        ConditionExpression: 'attribute_exists(id) AND attribute_not_exists(estado)',
        ExpressionAttributeValues: { ':d': 'DESCARTADO', ':j': `Descartado automáticamente: ${reason}`, ':now': now },
      }),
    );
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return;
    throw error;
  }
}

async function processRecord(record: DynamoDBRecord): Promise<void> {
  if (record.eventName !== 'INSERT' || !record.dynamodb?.NewImage) return;
  const table = tableNameFromStreamArn(record.eventSourceARN);
  if (!table) throw new Error('No se pudo obtener el nombre de la tabla del stream');

  // Los tipos de aws-lambda y del SDK describen el mismo formato AttributeValue de DynamoDB.
  const image = unmarshall(record.dynamodb.NewImage as unknown as Record<string, AttributeValue>) as NewReportImage;
  if (typeof image.id !== 'string') return;

  const validation = validateNewReport(image);
  if (!validation.ok) {
    await discardInvalid(table, image.id, validation.reason);
    return;
  }

  let vision: VisionTriage | null = null;
  if (validation.s3Key) {
    try {
      const photo = await readPhoto(validation.s3Key);
      if (photo) {
        vision = await classifyWithBedrock(
          photo.bytes,
          imageFormatFromKey(validation.s3Key, photo.contentType),
          buildUserContext(validation.tipo, validation.descripcion, validation.ubicacion),
        );
      }
    } catch (error) {
      console.warn('Bedrock/S3 no disponible, se usa clasificador local', { id: image.id, error: String(error) });
    }
  }

  if (vision) {
    await writeSuggestion(table, image.id, {
      severidadSugerida: vision.severidad,
      urgencia: vision.urgencia,
      confianza: vision.confianza,
      justificacion: vision.justificacion,
      origenSugerencia: 'AI_BEDROCK',
      tipoSugerido: vision.tipo,
    });
    return;
  }

  const local = classifyLocally({ incidentType: validation.tipo, description: validation.descripcion, locationLabel: validation.ubicacion });
  await writeSuggestion(table, image.id, {
    severidadSugerida: local.severity,
    urgencia: local.urgency,
    confianza: local.confidence,
    justificacion: local.justification,
    origenSugerencia: 'FALLBACK_LOCAL',
    tipoSugerido: validation.tipo,
  });
}

export const handler: Handler<DynamoDBStreamEvent, DynamoDBBatchResponse> = async (event) => {
  const batchItemFailures: DynamoDBBatchResponse['batchItemFailures'] = [];
  for (const record of event.Records) {
    try {
      await processRecord(record);
    } catch (error) {
      console.error('Error procesando reporte', { eventID: record.eventID, error: String(error) });
      const sequence = record.dynamodb?.SequenceNumber;
      if (sequence) batchItemFailures.push({ itemIdentifier: sequence });
    }
  }
  return { batchItemFailures };
};
