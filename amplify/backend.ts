import { defineBackend } from '@aws-amplify/backend';
import { Stack } from 'aws-cdk-lib';
import { Effect, Policy, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { EventSourceMapping, FilterCriteria, FilterRule, StartingPosition } from 'aws-cdk-lib/aws-lambda';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { clasificarFoto } from './functions/clasificar-foto/resource';
import { storage } from './storage/resource';

/**
 * Backend CotaCero M4 (us-east-1). Sandbox desplegado y verificado E2E (2026-12-12):
 * stack amplify-cotacero3d-Usuario-sandbox-266b6e27e6. Hosting: ver amplify.yml.
 */
const backend = defineBackend({ auth, data, storage, clasificarFoto });

const reportTable = backend.data.resources.tables['Report'];
const fn = backend.clasificarFoto.resources.lambda;
const dataStack = Stack.of(reportTable);

const streamArn = reportTable.tableStreamArn;
if (!streamArn) {
  throw new Error('La tabla Report no tiene DynamoDB Streams habilitado');
}

// Política en el stack de datos (no en el de la función) para evitar dependencias circulares.
// La Lambda obtiene el nombre de la tabla del eventSourceARN del stream: no necesita variable de entorno.
const reportPolicy = new Policy(dataStack, 'ClasificarFotoReportPolicy', {
  statements: [
    new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ['dynamodb:DescribeStream', 'dynamodb:GetRecords', 'dynamodb:GetShardIterator'],
      resources: [streamArn],
    }),
    new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ['dynamodb:ListStreams'],
      resources: ['*'], // ListStreams no admite permisos a nivel de recurso
    }),
    new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ['dynamodb:UpdateItem'],
      resources: [reportTable.tableArn],
    }),
  ],
});
fn.role?.attachInlinePolicy(reportPolicy);

// Solo INSERT: las actualizaciones que hace la propia Lambda no la vuelven a disparar.
const mapping = new EventSourceMapping(dataStack, 'ClasificarFotoReportStream', {
  target: fn,
  eventSourceArn: streamArn,
  startingPosition: StartingPosition.LATEST,
  batchSize: 5,
  retryAttempts: 3,
  bisectBatchOnError: true,
  reportBatchItemFailures: true,
  filters: [FilterCriteria.filter({ eventName: FilterRule.isEqual('INSERT') })],
});
mapping.node.addDependency(reportPolicy);

// Bedrock: solo Nova Lite vía el perfil us. (destinos us-east-1, us-east-2, us-west-2).
const fnStack = Stack.of(fn);
fn.addToRolePolicy(
  new PolicyStatement({
    effect: Effect.ALLOW,
    actions: ['bedrock:InvokeModel'],
    resources: [
      `arn:aws:bedrock:${fnStack.region}:${fnStack.account}:inference-profile/us.amazon.nova-lite-v1:0`,
      'arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-lite-v1:0',
      'arn:aws:bedrock:us-east-2::foundation-model/amazon.nova-lite-v1:0',
      'arn:aws:bedrock:us-west-2::foundation-model/amazon.nova-lite-v1:0',
    ],
  }),
);
