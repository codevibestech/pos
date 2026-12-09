import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { OFFLINE_SIGNING_PREFIX, offlineGrantClaimsSchema, offlineGrantRequestSchema, offlineGrantResponseSchema, errorResponseSchema } from '@pos/contracts';
import { buildOpenApiDocument } from './openapi.ts';
import { offlineExamplePublicKey } from './offline-openapi.ts';

test('offline Swagger examples match the request, signed claims, role policy and error contracts', () => {
  const operation = buildOpenApiDocument().paths?.['/auth/offline-grant']?.post;
  assert.ok(operation?.summary && operation.description);
  assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
  const body = operation.requestBody; assert.ok(body && 'content' in body && body.required);
  const requests = body.content['application/json']?.examples ?? {};
  for (const example of Object.values(requests)) { assert.ok(example && typeof example === 'object' && 'value' in example); offlineGrantRequestSchema.parse(example.value); }
  const legacy = requests.legacy; assert.ok(legacy && 'value' in legacy);
  const request = offlineGrantRequestSchema.parse(legacy.value);
  const desktop = requests.desktop; assert.ok(desktop && 'value' in desktop);
  assert.equal(offlineGrantRequestSchema.parse(desktop.value).staffVersion, 1);
  const key = createPublicKey({ key: Buffer.from(offlineExamplePublicKey, 'base64'), format: 'der', type: 'spki' });
  const success = operation.responses['200']; assert.ok(success && 'content' in success);
  assert.ok(success.headers?.['Cache-Control']);
  const examples = success.content?.['application/json']?.examples; assert.ok(examples);
  assert.equal(Object.keys(examples).length, 2);
  for (const example of Object.values(examples)) {
    assert.ok(example && typeof example === 'object' && 'value' in example);
    const grant = offlineGrantResponseSchema.parse(example.value);
    assert.equal(verify(null, Buffer.from(OFFLINE_SIGNING_PREFIX + grant.payload), key, Buffer.from(grant.signature, 'base64url')), true);
    const claims = offlineGrantClaimsSchema.parse(JSON.parse(grant.payload));
    assert.equal(claims.deviceId, request.deviceId); assert.equal(claims.nonce, request.nonce);
    assert.equal(claims.permissions.includes('party.patch'), claims.role === 'owner');
  }
  for (const [code, response] of Object.entries(operation.responses)) {
    if (Number(code) < 400) continue;
    assert.ok('content' in response);
    errorResponseSchema.parse(response.content?.['application/json']?.example);
  }
});
